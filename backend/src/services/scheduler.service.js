import { Task, Project, User, Notification, TaskActivity, StudyPlan, StudySession } from './models.repository.js';
import { logger } from '../utils/logger.js';
import { diffDaysBetweenKeys, toDateKey } from '../utils/dates.js';

export function nextOccurrence(date, rule) {
  const next = new Date(date);
  if (rule.frequency === 'daily') next.setUTCDate(next.getUTCDate() + rule.interval);
  else if (rule.frequency === 'weekly') {
    if (rule.weekdays?.length) {
      const days = [...new Set(rule.weekdays)].sort((a, b) => a - b), current = next.getUTCDay();
      const sameWeekNext = days.find((d) => d > current);
      if (sameWeekNext !== undefined) next.setUTCDate(next.getUTCDate() + sameWeekNext - current);
      else next.setUTCDate(next.getUTCDate() + (7 * rule.interval - current + days[0]));
    } else next.setUTCDate(next.getUTCDate() + 7 * rule.interval);
  } else if (rule.frequency === 'monthly') { const day = rule.dayOfMonth ?? next.getUTCDate(); next.setUTCMonth(next.getUTCMonth() + rule.interval, 1); const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate(); next.setUTCDate(Math.min(day, last)); }
  else if (rule.frequency === 'yearly') { const month = next.getUTCMonth(), day = next.getUTCDate(); next.setUTCDate(1); next.setUTCFullYear(next.getUTCFullYear() + rule.interval); next.setUTCMonth(month); const last = new Date(Date.UTC(next.getUTCFullYear(), month + 1, 0)).getUTCDate(); next.setUTCDate(Math.min(day, last)); }
  else next.setUTCDate(next.getUTCDate() + rule.interval);
  return next;
}

async function safeNotification(input) {
  try { await Notification.create(input); } catch (error) { if (error.code !== 11000) throw error; }
}

async function dueNotifications(now) {
  const soon = new Date(now.getTime() + 48 * 60 * 60_000);
  const prefsByOwner = new Map();
  const getPreferences = async (owner) => {
    const id = String(owner);
    if (!prefsByOwner.has(id)) { const user = await User.findById(owner).select('settings.notifications'); prefsByOwner.set(id, user?.settings?.notifications ?? {}); }
    return prefsByOwner.get(id);
  };
  const taskCursor = Task.find({ owner: { $ne: null }, tenantId: { $type: 'objectId' }, status: { $ne: 'completed' }, $or: [{ reminderAt: { $lte: now }, 'notificationState.notifiedReminderAt': null }, { dueDate: { $gte: now, $lte: soon } }, { dueDate: { $lt: now } }] }).select('owner tenantId title dueDate reminderAt notificationState').setOptions({ ownershipGuard: 'bypass:scheduler-tenant-notifications' }).cursor();
  for await (const task of taskCursor) {
    const prefs = await getPreferences(task.owner);
    if (task.reminderAt && task.reminderAt <= now && !task.notificationState?.notifiedReminderAt) {
      if (prefs.enabled && prefs.reminders) await safeNotification({ owner: task.owner, tenantId: task.tenantId, type: 'reminder', title: 'Task reminder', message: task.title, resourceType: 'task', resourceId: task._id, dedupeKey: `reminder:${task._id}:${task.reminderAt.toISOString()}` });
      await Task.updateOne({ _id: task._id, tenantId: task.tenantId, owner: task.owner }, { $set: { 'notificationState.notifiedReminderAt': now } });
    }
    if (!prefs.enabled) continue;
    if (task.dueDate && task.dueDate >= now && prefs.dueSoon) {
      const lead = (prefs.dueSoonLeadHours ?? 24) * 3_600_000;
      if (task.dueDate.getTime() - now.getTime() <= lead) await safeNotification({ owner: task.owner, tenantId: task.tenantId, type: 'due_soon', title: 'Task due soon', message: task.title, resourceType: 'task', resourceId: task._id, dedupeKey: `due-soon:${task._id}:${task.dueDate.toISOString()}` });
    } else if (task.dueDate && task.dueDate < now && prefs.overdue) {
      await safeNotification({ owner: task.owner, tenantId: task.tenantId, type: 'overdue', title: 'Task overdue', message: task.title, resourceType: 'task', resourceId: task._id, dedupeKey: `overdue:${task._id}:${task.dueDate.toISOString()}` });
    }
  }
  const projectCursor = Project.find({ owner: { $ne: null }, tenantId: { $type: 'objectId' }, status: { $nin: ['completed', 'archived'] }, deadline: { $gte: now, $lte: soon } }).select('owner tenantId name deadline').setOptions({ ownershipGuard: 'bypass:scheduler-tenant-projects' }).cursor();
  for await (const project of projectCursor) {
    const prefs = await getPreferences(project.owner);
    if (!prefs.enabled || !prefs.projectDeadlines) continue;
    const lead = (prefs.dueSoonLeadHours ?? 24) * 3_600_000;
    if (project.deadline.getTime() - now.getTime() <= lead) await safeNotification({ owner: project.owner, tenantId: project.tenantId, type: 'due_soon', title: 'Project deadline coming up', message: project.name, resourceType: 'project', resourceId: project._id, dedupeKey: `project-deadline:${project._id}:${project.deadline.toISOString()}` });
  }
}

async function recurringTasks(now) {
  const due = Task.find({ owner: { $ne: null }, tenantId: { $type: 'objectId' }, 'recurrence.nextAt': { $lte: now }, 'recurrence.frequency': { $ne: null } }).setOptions({ ownershipGuard: 'bypass:scheduler-recurring-tasks' }).cursor();
  for await (const source of due) {
    const scheduledAt = source.recurrence.nextAt, nextAt = nextOccurrence(scheduledAt, source.recurrence);
    if (source.recurrence.until && nextAt > source.recurrence.until) nextAt.setTime(0);
    const recurrenceKey = `${source._id}:${scheduledAt.toISOString()}`;
    const doc = source.toObject(); for (const key of ['_id', '__v', 'createdAt', 'updatedAt', 'completedAt', 'recurrenceKey']) delete doc[key];
    doc.title = source.title; doc.status = 'todo'; doc.completedAt = null; doc.owner = source.owner; doc.dueDate = scheduledAt; doc.reminderAt = null; doc.recurrence = null; doc.dependencies = []; doc.notificationState = {}; doc.studyLink = { plan: null, session: null, topic: null }; doc.subtasks = source.subtasks.map((s) => ({ title: s.title, position: s.position })); doc.recurrenceKey = recurrenceKey;
    try {
      const [created] = await Task.create([doc]);
      await TaskActivity.create({ owner: source.owner, tenantId: source.tenantId, task: created._id, action: 'recurrence_created', changes: { sourceTaskId: String(source._id) } });
      await safeNotification({ owner: source.owner, tenantId: source.tenantId, type: 'recurrence_created', title: 'Recurring task created', message: source.title, resourceType: 'task', resourceId: created._id, dedupeKey: `recurrence:${recurrenceKey}` });
    } catch (error) { if (error.code !== 11000) throw error; }
    await Task.updateOne({ _id: source._id, tenantId: source.tenantId, owner: source.owner, 'recurrence.nextAt': scheduledAt }, { $set: { 'recurrence.nextAt': nextAt.getTime() ? nextAt : null } });
  }
}

const STUDY_INTERVAL_MS = 15 * 60_000;
let lastStudyRun = 0;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * AI Study Planner reminders through the existing in-app notifications: today's sessions, missed
 * sessions and exams within three days. Dedupe keys make each reminder appear once per day (or once
 * per exam date); user notification preferences are respected.
 */
export async function studyNotifications(now, { force = false } = {}) {
  if (!force && now.getTime() - lastStudyRun < STUDY_INTERVAL_MS) return;
  lastStudyRun = now.getTime();
  const users = new Map();
  const userOf = async (owner) => {
    const id = String(owner);
    if (!users.has(id)) users.set(id, await User.findById(owner).select('settings.notifications timezone'));
    return users.get(id);
  };
  const cursor = StudyPlan.find({ status: 'active', tenantId: { $type: 'objectId' } }).select('owner tenantId title courseName inputs.examDate').setOptions({ ownershipGuard: 'bypass:scheduler-study-notifications' }).cursor();
  for await (const plan of cursor) {
    const user = await userOf(plan.owner);
    const prefs = user?.settings?.notifications ?? {};
    if (!prefs.enabled) continue;
    const todayKey = toDateKey(now, user.timezone || 'UTC');
    const base = { owner: plan.owner, tenantId: plan.tenantId, resourceType: 'study_plan', resourceId: plan._id };
    const [todayCount, missed] = await Promise.all([
      StudySession.countDocuments({ tenantId: plan.tenantId, plan: plan._id, status: { $ne: 'completed' }, date: todayKey }),
      StudySession.countDocuments({ tenantId: plan.tenantId, plan: plan._id, status: 'pending', date: { $lt: todayKey } }),
    ]);
    if (todayCount && prefs.dueSoon) await safeNotification({ ...base, type: 'study_session', title: 'Study sessions today', message: `${plural(todayCount, 'session')} planned for ${plan.courseName}.`, dedupeKey: `study-today:${plan._id}:${todayKey}` });
    if (missed && prefs.overdue) await safeNotification({ ...base, type: 'study_overdue', title: 'Missed study sessions', message: `${plural(missed, 'missed session')} in ${plan.title}. Reschedule them from the plan.`, dedupeKey: `study-overdue:${plan._id}:${todayKey}` });
    const daysLeft = diffDaysBetweenKeys(plan.inputs.examDate, todayKey);
    if (daysLeft >= 0 && daysLeft <= 3 && prefs.dueSoon) await safeNotification({ ...base, type: 'exam_soon', title: daysLeft === 0 ? 'Exam today' : `Exam in ${plural(daysLeft, 'day')}`, message: plan.courseName, dedupeKey: `exam-soon:${plan._id}:${plan.inputs.examDate}` });
  }
}

export async function runScheduler(now = new Date()) {
  await Promise.all([dueNotifications(now), recurringTasks(now), studyNotifications(now)]);
}

export function startScheduler() {
  let busy = false;
  const run = async () => { if (busy) return; busy = true; try { await runScheduler(); } catch (error) { logger.error({ err: error }, 'Scheduler run failed'); } finally { busy = false; } };
  const timer = setInterval(run, 60_000); timer.unref(); run(); return timer;
}
