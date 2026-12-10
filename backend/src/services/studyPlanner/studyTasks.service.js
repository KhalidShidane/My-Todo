import { Task, TaskActivity, StudySession, StudyTopic, PlatformSetting } from '../models.repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { endOfLocalDate } from '../../utils/dates.js';
import { refreshPlanStatus } from './planState.js';

// Links study sessions to regular My Todo tasks. A task is created through the same Task model and
// rules as the task API; the unique index on (tenantId, studyLink.session) makes duplicate creation
// impossible even when the user clicks the action several times concurrently.

export const TASK_STATUS_FOR_SESSION = { pending: 'todo', in_progress: 'in_progress', completed: 'completed' };
export const SESSION_STATUS_FOR_TASK = { todo: 'pending', in_progress: 'in_progress', completed: 'completed' };

const bullet = (title, items) => (items?.length ? `\n\n${title}:\n${items.map((x) => `- ${x}`).join('\n')}` : '');

function taskFieldsFor(session, plan, topicName, timezone) {
  const header = [plan.courseName, topicName].filter(Boolean).join(' · ');
  return {
    title: session.title.slice(0, 200),
    description: `${header}${session.description ? `\n${session.description}` : ''}${bullet('Objectives', session.objectives)}${bullet('Activities', session.activities)}`.slice(0, 5000),
    notes: `Estimated duration: ${session.durationMinutes} minutes. Study plan: ${plan.title}.`.slice(0, 10000),
    dueDate: endOfLocalDate(session.date, timezone),
    allDay: true,
  };
}

/**
 * Creates tasks for the given sessions that have none yet.
 * @returns {Promise<{ tasks: object[], createdCount: number, alreadyLinkedCount: number }>}
 */
export async function addSessionsToTasks({ tenantId, ownerId, timezone, plan, sessionIds = null }) {
  const scope = { tenantId, plan: plan._id, ...(sessionIds ? { _id: { $in: sessionIds } } : { status: { $ne: 'completed' } }) };
  const candidates = await StudySession.find(scope).sort({ date: 1, order: 1 });
  if (sessionIds && candidates.length !== new Set(sessionIds.map(String)).size) throw new ApiError(404, 'NOT_FOUND', 'Study session not found.');
  const linkedIds = candidates.filter((s) => s.task).map((s) => s.task);
  const stillLinked = new Set((linkedIds.length ? await Task.find({ tenantId, _id: { $in: linkedIds } }).select('_id') : []).map((t) => String(t._id)));
  const pending = candidates.filter((s) => !s.task || !stillLinked.has(String(s.task)));
  const alreadyLinkedCount = candidates.length - pending.length;
  if (!pending.length) return { tasks: [], createdCount: 0, alreadyLinkedCount };

  const platform = await PlatformSetting.findById('platform').select('limits');
  const limit = platform?.limits?.maxTasksPerUser ?? 10000;
  if (await Task.countDocuments({ tenantId }) + pending.length > limit) throw new ApiError(409, 'TASK_LIMIT_REACHED', 'Adding these sessions would exceed your task limit.');

  const topicNames = new Map((await StudyTopic.find({ tenantId, plan: plan._id }).select('name')).map((t) => [String(t._id), t.name]));
  const tasks = [];
  let createdCount = 0;
  for (const session of pending) {
    let task;
    try {
      task = await Task.create({
        ...taskFieldsFor(session, plan, session.topic ? topicNames.get(String(session.topic)) : '', timezone),
        owner: ownerId,
        tenantId,
        status: TASK_STATUS_FOR_SESSION[session.status],
        priority: session.priority,
        tags: ['study'],
        studyLink: { plan: plan._id, session: session._id, topic: session.topic ?? null },
      });
      createdCount += 1;
      await TaskActivity.create({ owner: ownerId, tenantId, task: task._id, action: 'created', changes: { source: 'study_planner', studyPlanId: String(plan._id) } });
    } catch (error) {
      if (error.code !== 11000) throw error;
      task = await Task.findOne({ tenantId, 'studyLink.session': session._id }); // created by a concurrent request
    }
    if (task) {
      await StudySession.updateOne({ _id: session._id, tenantId }, { $set: { task: task._id } });
      tasks.push(task);
    }
  }
  return { tasks, createdCount, alreadyLinkedCount };
}

/** Mirrors a session's status onto its linked task. Returns the updated task, or null. */
export async function syncTaskFromSession(tenantId, ownerId, session) {
  if (!session.task) return null;
  const task = await Task.findOne({ _id: session.task, tenantId });
  if (!task) {
    await StudySession.updateOne({ _id: session._id, tenantId }, { $set: { task: null } });
    return null;
  }
  const status = TASK_STATUS_FOR_SESSION[session.status];
  if (task.status === status) return task;
  const updated = await Task.findOneAndUpdate({ _id: task._id, tenantId }, { $set: { status, completedAt: status === 'completed' ? new Date() : null } }, { returnDocument: 'after', runValidators: true });
  await TaskActivity.create({ owner: ownerId, tenantId, task: task._id, action: status === 'completed' ? 'completed' : task.status === 'completed' ? 'reopened' : 'status_changed', changes: { status: { from: task.status, to: status }, source: 'study_planner' } });
  return updated;
}

/** Keeps a linked task's title and due date aligned with an edited/rescheduled session. */
export async function syncTaskSchedule(tenantId, session, timezone) {
  if (!session.task) return null;
  return Task.findOneAndUpdate(
    { _id: session.task, tenantId },
    { $set: { title: session.title.slice(0, 200), dueDate: endOfLocalDate(session.date, timezone), allDay: true } },
    { returnDocument: 'after', runValidators: true },
  );
}

/**
 * Called after task status changes from My Tasks (single, status, bulk): linked sessions follow the
 * task, and plan completion is refreshed. Unlinked tasks are ignored.
 */
export async function syncSessionsFromTasks(tenantId, tasks) {
  const plans = new Set();
  for (const task of tasks) {
    const sessionId = task?.studyLink?.session;
    if (!sessionId) continue;
    const status = SESSION_STATUS_FOR_TASK[task.status];
    const session = await StudySession.findOne({ _id: sessionId, tenantId, task: task._id });
    if (!session || session.status === status) continue;
    const set = { status, completedAt: status === 'completed' ? new Date() : null };
    if (status === 'in_progress' && !session.startedAt) set.startedAt = new Date();
    await StudySession.updateOne({ _id: session._id, tenantId }, { $set: set });
    plans.add(String(session.plan));
  }
  for (const planId of plans) await refreshPlanStatus(tenantId, planId);
}

/** Deleted tasks leave their sessions in place, just unlinked. */
export async function unlinkDeletedTasks(tenantId, taskIds) {
  if (!taskIds.length) return;
  await StudySession.updateMany({ tenantId, task: { $in: taskIds } }, { $set: { task: null } });
}
