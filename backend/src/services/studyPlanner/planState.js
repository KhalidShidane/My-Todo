import mongoose from 'mongoose';
import { StudyPlan, StudyTopic, StudySession, User, Notification } from '../models.repository.js';
import { generationStaleAfterMs } from '../ai/aiProvider.js';
import { notFound } from '../../utils/ApiError.js';
import { diffDaysBetweenKeys } from '../../utils/dates.js';
import { nextSessionOf, planProgress, topicProgress } from './planMath.js';

export { nameKeyOf } from '../../models/plugins.js';

export const toObjectId = (id) => new mongoose.Types.ObjectId(String(id));

/** Plan lookup that always combines the id with the caller's tenant (404 for anything else). */
export async function findPlan(tenantId, planId) {
  const plan = await StudyPlan.findOne({ _id: planId, tenantId });
  if (!plan) throw notFound('Study plan');
  return expireStaleGeneration(plan);
}

/** A job that outlived every possible provider timeout was interrupted (e.g. server restart). */
export async function expireStaleGeneration(plan) {
  if (plan.generation?.state !== 'running' || !plan.generation.startedAt) return plan;
  const limit = generationStaleAfterMs();
  if (Date.now() - plan.generation.startedAt.getTime() < limit) return plan;
  const failed = { state: 'failed', kind: plan.generation.kind, startedAt: plan.generation.startedAt, finishedAt: new Date(), errorCode: 'AI_TIMEOUT', errorMessage: 'The AI request was interrupted. Please try again.' };
  await StudyPlan.updateOne({ _id: plan._id, tenantId: plan.tenantId, 'generation.state': 'running', 'generation.startedAt': plan.generation.startedAt }, { $set: { generation: failed } });
  plan.generation = failed;
  return plan;
}

export function serializeSession(session) {
  const d = typeof session.toJSON === 'function' ? session.toJSON() : { ...session, id: String(session._id) };
  d.planId = String(d.plan);
  d.topicId = d.topic ? String(d.topic) : null;
  d.taskId = d.task ? String(d.task) : null;
  delete d.plan; delete d.topic; delete d.task; delete d._id; delete d.owner; delete d.tenantId; delete d.__v;
  return d;
}

export function serializeTopic(topic, sessions) {
  const d = topic.toJSON();
  d.planId = String(d.plan);
  delete d.plan;
  return { ...d, ...topicProgress(topic, sessions) };
}

export function serializePlan(plan, todayKey) {
  const d = plan.toJSON();
  d.daysRemaining = todayKey ? diffDaysBetweenKeys(d.inputs.examDate, todayKey) : null;
  return d;
}

/** Days view: day number, goal, topics and time totals for each date that has sessions. */
export function buildDays(plan, sessions, topics) {
  const goals = new Map((plan.days ?? []).map((d) => [d.date, d.goal]));
  const topicNames = new Map(topics.map((t) => [String(t._id), t.name]));
  const byDate = new Map();
  for (const s of sessions) {
    const day = byDate.get(s.date) ?? { date: s.date, goal: goals.get(s.date) ?? '', topics: [], totalMinutes: 0, completedMinutes: 0, sessionCount: 0, completedCount: 0 };
    day.totalMinutes += s.durationMinutes;
    day.sessionCount += 1;
    if (s.status === 'completed') { day.completedMinutes += s.durationMinutes; day.completedCount += 1; }
    const name = s.topic ? topicNames.get(String(s.topic)) : null;
    if (name && !day.topics.includes(name)) day.topics.push(name);
    byDate.set(s.date, day);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d, i) => ({ ...d, dayNumber: i + 1 }));
}

/** Everything the plan detail page needs, with progress derived from stored sessions. */
export async function loadPlanBundle(tenantId, plan, todayKey) {
  const [topics, sessions] = await Promise.all([
    StudyTopic.find({ tenantId, plan: plan._id }).sort({ order: 1, createdAt: 1 }),
    StudySession.find({ tenantId, plan: plan._id }).sort({ date: 1, order: 1 }),
  ]);
  const next = nextSessionOf(sessions, todayKey);
  return {
    plan: serializePlan(plan, todayKey),
    progress: planProgress(sessions, topics),
    topics: topics.map((t) => serializeTopic(t, sessions)),
    sessions: sessions.map(serializeSession),
    days: buildDays(plan, sessions, topics),
    nextSessionId: next ? String(next._id) : null,
    today: todayKey,
  };
}

async function notificationsEnabled(ownerId) {
  const user = await User.findById(ownerId).select('settings.notifications');
  return Boolean(user?.settings?.notifications?.enabled);
}

export async function safeNotification(input) {
  try { await Notification.create(input); } catch (error) { if (error.code !== 11000) throw error; }
}

/**
 * Keeps plan status consistent with its sessions: an active plan whose sessions are all completed
 * becomes completed (with a one-time notification); reopening a session makes it active again.
 */
export async function refreshPlanStatus(tenantId, planId) {
  const plan = await StudyPlan.findOne({ _id: planId, tenantId }).select('status owner title courseName notificationState');
  if (!plan || !['active', 'completed'].includes(plan.status)) return plan?.status ?? null;
  const [total, done] = await Promise.all([
    StudySession.countDocuments({ tenantId, plan: plan._id }),
    StudySession.countDocuments({ tenantId, plan: plan._id, status: 'completed' }),
  ]);
  const complete = total > 0 && total === done;
  if (complete && plan.status === 'active') {
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { status: 'completed', completedAt: new Date() } });
    if (!plan.notificationState?.completedNotifiedAt && await notificationsEnabled(plan.owner)) {
      await safeNotification({ owner: plan.owner, tenantId, type: 'study_plan_completed', title: 'Study plan completed', message: plan.title, resourceType: 'study_plan', resourceId: plan._id, dedupeKey: `study-plan-completed:${plan._id}` });
      await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { 'notificationState.completedNotifiedAt': new Date() } });
    }
    return 'completed';
  }
  if (!complete && plan.status === 'completed') {
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { status: 'active', completedAt: null } });
    return 'active';
  }
  return plan.status;
}
