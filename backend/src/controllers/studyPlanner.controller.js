import { StudyPlan, StudyTopic, StudySession, Task, Notification, AiUsage, PlatformSetting } from '../services/models.repository.js';
import { ApiError, notFound, validationError } from '../utils/ApiError.js';
import { sendSuccess, sendPaginated, paginationMeta } from '../utils/http.js';
import { addDaysToKey, todayRange } from '../utils/dates.js';
import { withTransaction } from '../utils/transaction.js';
import { STUDY_LIMITS } from '../config/constants.js';
import { mapTask } from '../services/taskMapper.js';
import { aiProviderStatus } from '../services/ai/aiProvider.js';
import { consistencyOf, feasibilityIssues, rescheduleMissed } from '../services/studyPlanner/planMath.js';
import { nameKeyOf, findPlan, loadPlanBundle, refreshPlanStatus, serializePlan, serializeSession, toObjectId, expireStaleGeneration } from '../services/studyPlanner/planState.js';
import { FEATURE, applyAdjustment, assertAiAvailable, claimGeneration, startGenerationJob } from '../services/studyPlanner/generation.service.js';
import { addSessionsToTasks, syncTaskFromSession, syncTaskSchedule } from '../services/studyPlanner/studyTasks.service.js';

// AI Study Planner API (docs/API-SPECIFICATION.md §study planner). Every query combines the
// resource id with the tenant resolved from the authenticated account; the model guard rejects
// any query that forgets it.

const ctx = (req) => ({ tenantId: toObjectId(req.tenant.id), ownerId: toObjectId(req.user.id), timezone: req.user.timezone || 'UTC', todayKey: todayRange(req.user.timezone || 'UTC').key });
const maxKey = (a, b) => (a > b ? a : b);
const UNLINK = { 'studyLink.plan': null, 'studyLink.session': null, 'studyLink.topic': null };
const CONTENT_FIELDS = ['title', 'description', 'objectives', 'activities', 'date', 'durationMinutes', 'type', 'priority', 'topicId'];

async function sendBundle(res, req, planOrId, status = 200, extra = {}) {
  const { tenantId, todayKey } = ctx(req);
  // A loaded plan document is used as-is; anything else is an id (note: ObjectId has an `_id` getter).
  const plan = planOrId?.inputs ? planOrId : await findPlan(tenantId, planOrId);
  return res.status(status).json({ success: true, data: { ...(await loadPlanBundle(tenantId, plan, todayKey)), ...extra } });
}

function assertNotGenerating(plan) {
  if (plan.generation?.state === 'running') throw new ApiError(409, 'GENERATION_IN_PROGRESS', 'The AI is working on this plan. Please wait for it to finish.');
}

function assertSessionDate(plan, date) {
  if (date < plan.inputs.startDate || date > plan.inputs.examDate) {
    throw validationError([{ field: 'date', message: `Choose a date between ${plan.inputs.startDate} and ${plan.inputs.examDate}.` }]);
  }
}

async function topicForPlan(tenantId, plan, topicId) {
  if (!topicId) return null;
  const topic = await StudyTopic.findOne({ _id: topicId, tenantId, plan: plan._id });
  if (!topic) throw notFound('Topic');
  return topic;
}

async function nextOrderOn(tenantId, planId, date) {
  const last = await StudySession.findOne({ tenantId, plan: planId, date }).sort({ order: -1 }).select('order');
  return last ? last.order + 1 : 0;
}

/** List-card summaries computed with aggregations (no per-plan queries). */
async function summarizePlans(tenantId, plans, todayKey) {
  const planIds = plans.map((p) => p._id);
  if (!planIds.length) return [];
  const completedCond = { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] };
  const [sessionAgg, topicDocs, topicAgg, nextAgg] = await Promise.all([
    StudySession.aggregate([{ $match: { tenantId, plan: { $in: planIds } } }, { $group: {
      _id: '$plan', total: { $sum: 1 }, completed: { $sum: completedCond }, totalMinutes: { $sum: '$durationMinutes' },
      completedMinutes: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$durationMinutes', 0] } },
      missed: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'pending'] }, { $lt: ['$date', todayKey] }] }, 1, 0] } },
    } }]),
    StudyTopic.find({ tenantId, plan: { $in: planIds } }).select('plan manuallyCompleted'),
    StudySession.aggregate([{ $match: { tenantId, plan: { $in: planIds }, topic: { $ne: null } } }, { $group: { _id: '$topic', total: { $sum: 1 }, completed: { $sum: completedCond } } }]),
    StudySession.aggregate([{ $match: { tenantId, plan: { $in: planIds }, status: { $ne: 'completed' }, date: { $gte: todayKey } } }, { $sort: { date: 1, order: 1 } }, { $group: { _id: '$plan', session: { $first: '$$ROOT' } } }]),
  ]);
  const sessionsBy = new Map(sessionAgg.map((x) => [String(x._id), x]));
  const topicStats = new Map(topicAgg.map((x) => [String(x._id), x]));
  const nextBy = new Map(nextAgg.map((x) => [String(x._id), x.session]));
  return plans.map((plan) => {
    const id = String(plan._id);
    const s = sessionsBy.get(id) ?? { total: 0, completed: 0, totalMinutes: 0, completedMinutes: 0, missed: 0 };
    const topics = topicDocs.filter((t) => String(t.plan) === id);
    const completedTopics = topics.filter((t) => { const st = topicStats.get(String(t._id)); return t.manuallyCompleted || (st && st.total > 0 && st.completed === st.total); }).length;
    const next = nextBy.get(id);
    const data = serializePlan(plan, todayKey);
    delete data.days;
    delete data.pendingAdjustment;
    return {
      ...data,
      hasPendingAdjustment: Boolean(plan.pendingAdjustment),
      progress: { percent: s.totalMinutes ? Math.round((s.completedMinutes / s.totalMinutes) * 100) : 0, totalSessions: s.total, completedSessions: s.completed, totalMinutes: s.totalMinutes, completedMinutes: s.completedMinutes, missedSessions: s.missed, totalTopics: topics.length, completedTopics },
      nextSession: next ? { id: String(next._id), title: next.title, date: next.date, durationMinutes: next.durationMinutes, type: next.type, status: next.status } : null,
    };
  });
}

export const studyPlanner = {
  aiStatus: async (req, res) => {
    const { tenantId } = ctx(req);
    const [settings, usedToday] = await Promise.all([
      PlatformSetting.findById('platform').select('ai'),
      AiUsage.countDocuments({ tenantId, createdAt: { $gte: new Date(Date.now() - 86_400_000) } }),
    ]);
    const status = aiProviderStatus();
    sendSuccess(res, { configured: status.configured, enabled: settings?.ai?.enabled !== false, provider: status.provider, model: status.model, dailyLimit: settings?.ai?.dailyRequestsPerUser ?? STUDY_LIMITS.defaultDailyAiRequests, usedToday });
  },

  list: async (req, res) => {
    const { tenantId, todayKey } = ctx(req);
    const { page, limit, status } = req.validated.query;
    const filter = { tenantId, ...(status ? { status } : {}) };
    const [plans, total] = await Promise.all([StudyPlan.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), StudyPlan.countDocuments(filter)]);
    await Promise.all(plans.map(expireStaleGeneration));
    sendPaginated(res, await summarizePlans(tenantId, plans, todayKey), paginationMeta(page, limit, total));
  },

  create: async (req, res) => {
    const { tenantId, ownerId, timezone, todayKey } = ctx(req);
    const b = req.validated.body;
    const inputs = {
      startDate: b.startDate ?? todayKey, examDate: b.examDate, dailyMinutes: b.dailyMinutes, studyDays: b.studyDays, knowledgeLevel: b.knowledgeLevel,
      goal: b.goal, customGoal: b.goal === 'custom' ? b.customGoal : '', preferredTime: b.preferredTime ?? null, breakMinutes: b.breakMinutes ?? null,
      courseDifficulty: b.courseDifficulty ?? null, instructions: b.instructions, completedTopics: b.completedTopics, difficultTopics: b.difficultTopics,
    };
    const issues = feasibilityIssues(inputs, todayKey);
    if (issues.length) throw validationError(issues);
    if (await StudyPlan.countDocuments({ tenantId }) >= STUDY_LIMITS.maxPlansPerUser) throw new ApiError(409, 'STUDY_PLAN_LIMIT_REACHED', `You can keep up to ${STUDY_LIMITS.maxPlansPerUser} study plans. Delete an old plan first.`);
    await assertAiAvailable(tenantId);

    const known = new Set(b.completedTopics.map(nameKeyOf));
    const [plan] = await StudyPlan.create([{
      owner: ownerId, tenantId, title: b.title ?? b.courseName, courseName: b.courseName, status: 'draft', inputs,
      generation: { state: 'running', kind: FEATURE.create, startedAt: new Date() },
    }]);
    try {
      await StudyTopic.insertMany(b.topics.map((t, order) => ({ owner: ownerId, tenantId, plan: plan._id, name: t.name, nameKey: nameKeyOf(t.name), description: t.description, order, alreadyKnown: known.has(nameKeyOf(t.name)) })));
    } catch (error) {
      await StudyPlan.deleteOne({ _id: plan._id, tenantId });
      throw error;
    }
    startGenerationJob({ tenantId, ownerId, planId: plan._id, feature: FEATURE.create, timezone });
    return sendBundle(res, req, plan, 202);
  },

  get: async (req, res) => sendBundle(res, req, req.validated.params.planId),

  update: async (req, res) => {
    const { tenantId, todayKey } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const b = req.validated.body;
    const set = { userModifiedAt: new Date() };
    for (const key of ['title', 'courseName']) if (b[key] !== undefined) set[key] = b[key];
    if (b.summary !== undefined) set['overview.summary'] = b.summary;
    if (b.status) set.status = b.status === 'archived' ? 'archived' : (plan.status === 'archived' ? 'active' : plan.status);
    const inputs = plan.inputs.toObject();
    for (const key of ['startDate', 'examDate', 'dailyMinutes', 'studyDays', 'knowledgeLevel', 'goal', 'customGoal', 'preferredTime', 'breakMinutes', 'courseDifficulty', 'instructions']) if (b[key] !== undefined) inputs[key] = b[key];
    if (inputs.goal !== 'custom') inputs.customGoal = '';
    if (inputs.goal === 'custom' && !inputs.customGoal?.trim()) throw validationError([{ field: 'customGoal', message: 'Describe your custom goal.' }]);
    if (inputs.examDate <= inputs.startDate) throw validationError([{ field: 'examDate', message: 'The exam date must be after the start date.' }]);
    const topics = await StudyTopic.find({ tenantId, plan: plan._id });
    const topicKeys = new Map(topics.map((t) => [t.nameKey, t.name]));
    for (const field of ['completedTopics', 'difficultTopics']) {
      if (b[field] === undefined) continue;
      if (b[field].some((n) => !topicKeys.has(nameKeyOf(n)))) throw validationError([{ field, message: 'Only choose topics from this plan.' }]);
      inputs[field] = [...new Set(b[field].map((n) => topicKeys.get(nameKeyOf(n))))];
    }
    set.inputs = inputs;
    if (b.dayGoals) {
      const goals = new Map(b.dayGoals.map((d) => [d.date, d.goal]));
      set.days = plan.days.map((d) => ({ date: d.date, goal: goals.has(d.date) ? goals.get(d.date) : d.goal }));
    }
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: set });
    if (b.completedTopics !== undefined) {
      const known = new Set(inputs.completedTopics.map(nameKeyOf));
      await StudyTopic.bulkWrite(topics.map((t) => ({ updateOne: { filter: { _id: t._id, tenantId }, update: { $set: { alreadyKnown: known.has(t.nameKey) } } } })));
    }
    if (b.status === 'active') await refreshPlanStatus(tenantId, plan._id);
    const sessionsAfterExam = await StudySession.countDocuments({ tenantId, plan: plan._id, status: { $ne: 'completed' }, date: { $gte: inputs.examDate } });
    const pastExam = inputs.examDate <= todayKey;
    return sendBundle(res, req, plan._id, 200, { warnings: { sessionsAfterExam, examDateInPast: pastExam } });
  },

  remove: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const { taskStrategy } = req.validated.query;
    const linked = await Task.find({ tenantId, 'studyLink.plan': plan._id }).select('_id');
    const linkedIds = linked.map((t) => t._id);
    await withTransaction(async (session) => {
      const opts = session ? { session } : {};
      if (taskStrategy === 'delete' && linkedIds.length) {
        await Task.deleteMany({ tenantId, _id: { $in: linkedIds } }, opts);
        await Task.updateMany({ tenantId, dependencies: { $in: linkedIds } }, { $pull: { dependencies: { $in: linkedIds } } }, opts);
        await Notification.deleteMany({ tenantId, resourceType: 'task', resourceId: { $in: linkedIds } }, opts);
      } else if (linkedIds.length) {
        await Task.updateMany({ tenantId, _id: { $in: linkedIds } }, { $set: UNLINK }, opts);
      }
      await StudySession.deleteMany({ tenantId, plan: plan._id }, opts);
      await StudyTopic.deleteMany({ tenantId, plan: plan._id }, opts);
      await Notification.deleteMany({ tenantId, resourceType: 'study_plan', resourceId: plan._id }, opts);
      await StudyPlan.deleteOne({ _id: plan._id, tenantId }, opts);
    });
    sendSuccess(res, { id: String(plan._id), deleted: true, taskStrategy, affectedTaskCount: linkedIds.length });
  },

  regenerate: async (req, res) => {
    const { tenantId, ownerId, timezone } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    if (plan.status === 'archived') throw new ApiError(409, 'PLAN_ARCHIVED', 'Restore this plan before regenerating it.');
    await assertAiAvailable(tenantId);
    const claimed = await claimGeneration(tenantId, plan._id, FEATURE.regenerate);
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { pendingAdjustment: null } });
    startGenerationJob({ tenantId, ownerId, planId: plan._id, feature: FEATURE.regenerate, timezone, options: { preserveEdits: req.validated.body.preserveEdits } });
    claimed.pendingAdjustment = null;
    return sendBundle(res, req, claimed, 202);
  },

  adjust: async (req, res) => {
    const { tenantId, ownerId, timezone, todayKey } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    if (plan.status === 'archived') throw new ApiError(409, 'PLAN_ARCHIVED', 'Restore this plan before adjusting it.');
    const { request, preserveEdits, ...patch } = req.validated.body;
    const inputsPatch = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const merged = { ...plan.inputs.toObject(), ...inputsPatch };
    const issues = feasibilityIssues({ ...merged, startDate: maxKey(merged.startDate, todayKey) }, todayKey);
    if (issues.length) throw validationError(issues);
    await assertAiAvailable(tenantId);
    const claimed = await claimGeneration(tenantId, plan._id, FEATURE.adjust);
    startGenerationJob({ tenantId, ownerId, planId: plan._id, feature: FEATURE.adjust, timezone, options: { request, inputsPatch, preserveEdits } });
    return sendBundle(res, req, claimed, 202);
  },

  applyAdjustment: async (req, res) => {
    const { tenantId } = ctx(req);
    const result = await applyAdjustment({ tenantId, planId: req.validated.params.planId, proposalId: req.validated.body.proposalId });
    return sendBundle(res, req, req.validated.params.planId, 200, { applied: result });
  },

  discardAdjustment: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { pendingAdjustment: null } });
    return sendBundle(res, req, plan._id);
  },

  // ------------------------------------------------------------ Topics
  createTopic: async (req, res) => {
    const { tenantId, ownerId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const count = await StudyTopic.countDocuments({ tenantId, plan: plan._id });
    if (count >= STUDY_LIMITS.maxTopics) throw new ApiError(409, 'TOPIC_LIMIT_REACHED', `A plan can have at most ${STUDY_LIMITS.maxTopics} topics.`);
    await StudyTopic.create({ owner: ownerId, tenantId, plan: plan._id, ...req.validated.body, order: count });
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { userModifiedAt: new Date() } });
    return sendBundle(res, req, plan._id, 201);
  },

  updateTopic: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const topic = await topicForPlan(tenantId, plan, req.validated.params.topicId);
    const { completed, ...fields } = req.validated.body;
    const oldName = topic.name;
    topic.set(fields);
    if (completed !== undefined) { topic.manuallyCompleted = completed; topic.completedAt = completed ? new Date() : null; }
    await topic.save();
    if (fields.name && fields.name !== oldName) {
      const rename = (list) => list.map((n) => (nameKeyOf(n) === nameKeyOf(oldName) ? fields.name : n));
      await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { 'inputs.completedTopics': rename(plan.inputs.completedTopics), 'inputs.difficultTopics': rename(plan.inputs.difficultTopics), userModifiedAt: new Date() } });
    }
    return sendBundle(res, req, plan._id);
  },

  removeTopic: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const topic = await topicForPlan(tenantId, plan, req.validated.params.topicId);
    const drop = (list) => list.filter((n) => nameKeyOf(n) !== topic.nameKey);
    await StudySession.updateMany({ tenantId, plan: plan._id, topic: topic._id }, { $set: { topic: null } });
    await Task.updateMany({ tenantId, 'studyLink.topic': topic._id }, { $set: { 'studyLink.topic': null } });
    await StudyTopic.deleteOne({ _id: topic._id, tenantId });
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { 'inputs.completedTopics': drop(plan.inputs.completedTopics), 'inputs.difficultTopics': drop(plan.inputs.difficultTopics), userModifiedAt: new Date() } });
    return sendBundle(res, req, plan._id);
  },

  // ------------------------------------------------------------ Sessions
  createSession: async (req, res) => {
    const { tenantId, ownerId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const { topicId, ...fields } = req.validated.body;
    assertSessionDate(plan, fields.date);
    const topic = await topicForPlan(tenantId, plan, topicId);
    if (await StudySession.countDocuments({ tenantId, plan: plan._id }) >= STUDY_LIMITS.maxSessionsPerPlan) throw new ApiError(409, 'SESSION_LIMIT_REACHED', `A plan can have at most ${STUDY_LIMITS.maxSessionsPerPlan} sessions.`);
    await StudySession.create({ ...fields, owner: ownerId, tenantId, plan: plan._id, topic: topic?._id ?? null, order: await nextOrderOn(tenantId, plan._id, fields.date), origin: 'user', userEdited: true });
    if (!plan.days.some((d) => d.date === fields.date)) await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $push: { days: { $each: [{ date: fields.date, goal: '' }], $sort: { date: 1 } } } });
    if (plan.status === 'draft') await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: { status: 'active' } });
    await refreshPlanStatus(tenantId, plan._id);
    return sendBundle(res, req, plan._id, 201);
  },

  updateSession: async (req, res) => {
    const { tenantId, timezone } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const session = await StudySession.findOne({ _id: req.validated.params.sessionId, tenantId, plan: plan._id });
    if (!session) throw notFound('Study session');
    const { topicId, ...fields } = req.validated.body;
    if (fields.date !== undefined) assertSessionDate(plan, fields.date);
    if (topicId !== undefined) session.topic = (await topicForPlan(tenantId, plan, topicId))?._id ?? null;
    const dateChanged = fields.date !== undefined && fields.date !== session.date;
    const titleChanged = fields.title !== undefined && fields.title !== session.title;
    if (dateChanged) session.order = await nextOrderOn(tenantId, plan._id, fields.date);
    session.set(fields);
    if (CONTENT_FIELDS.some((k) => req.validated.body[k] !== undefined)) session.userEdited = true;
    await session.save();
    if (dateChanged && !plan.days.some((d) => d.date === session.date)) await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $push: { days: { $each: [{ date: session.date, goal: '' }], $sort: { date: 1 } } } });
    const task = dateChanged || titleChanged ? await syncTaskSchedule(tenantId, session, timezone) : null;
    sendSuccess(res, { session: serializeSession(session), task: task ? mapTask(task) : null });
  },

  sessionStatus: async (req, res) => {
    const { tenantId, ownerId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const session = await StudySession.findOne({ _id: req.validated.params.sessionId, tenantId, plan: plan._id });
    if (!session) throw notFound('Study session');
    const { status, actualMinutes } = req.validated.body;
    session.status = status;
    if (actualMinutes !== undefined) session.actualMinutes = actualMinutes;
    await session.save();
    const task = await syncTaskFromSession(tenantId, ownerId, session);
    const planStatus = await refreshPlanStatus(tenantId, plan._id);
    sendSuccess(res, { session: serializeSession(session), task: task ? mapTask(task) : null, planStatus });
  },

  reschedule: async (req, res) => {
    const { tenantId, timezone } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const session = await StudySession.findOne({ _id: req.validated.params.sessionId, tenantId, plan: plan._id });
    if (!session) throw notFound('Study session');
    const { date } = req.validated.body;
    assertSessionDate(plan, date);
    if (date !== session.date) {
      session.order = await nextOrderOn(tenantId, plan._id, date);
      session.date = date;
      session.userEdited = true;
      await session.save();
      if (!plan.days.some((d) => d.date === date)) await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $push: { days: { $each: [{ date, goal: '' }], $sort: { date: 1 } } } });
    }
    const task = await syncTaskSchedule(tenantId, session, timezone);
    sendSuccess(res, { session: serializeSession(session), task: task ? mapTask(task) : null });
  },

  reorder: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const { date, sessionIds } = req.validated.body;
    const unique = [...new Set(sessionIds)];
    const sessions = await StudySession.find({ tenantId, plan: plan._id, date }).select('_id');
    if (unique.length !== sessions.length || !sessions.every((s) => unique.includes(String(s._id)))) throw validationError([{ field: 'sessionIds', message: 'List every session of that day exactly once.' }]);
    await StudySession.bulkWrite(unique.map((id, order) => ({ updateOne: { filter: { _id: id, tenantId, plan: plan._id }, update: { $set: { order } } } })));
    return sendBundle(res, req, plan._id);
  },

  rescheduleMissed: async (req, res) => {
    const { tenantId, timezone, todayKey } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const sessions = await StudySession.find({ tenantId, plan: plan._id });
    const { moves, overflow, unplaced } = rescheduleMissed(sessions, { todayKey, ...plan.inputs.toObject() });
    const orderOn = new Map();
    for (const move of moves) {
      const order = orderOn.get(move.to) ?? await nextOrderOn(tenantId, plan._id, move.to);
      orderOn.set(move.to, order + 1);
      const session = await StudySession.findOneAndUpdate({ _id: move.id, tenantId, plan: plan._id }, { $set: { date: move.to, order } }, { returnDocument: 'after' });
      if (session?.task) await syncTaskSchedule(tenantId, session, timezone);
    }
    const dates = new Set(plan.days.map((d) => d.date));
    const added = [...new Set(moves.map((m) => m.to))].filter((d) => !dates.has(d)).map((date) => ({ date, goal: '' }));
    if (added.length) await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $push: { days: { $each: added, $sort: { date: 1 } } } });
    return sendBundle(res, req, plan._id, 200, { rescheduled: { moved: moves.length, overflow, unplaced } });
  },

  removeSession: async (req, res) => {
    const { tenantId } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    assertNotGenerating(plan);
    const session = await StudySession.findOneAndDelete({ _id: req.validated.params.sessionId, tenantId, plan: plan._id });
    if (!session) throw notFound('Study session');
    if (session.task) await Task.updateOne({ _id: session.task, tenantId }, { $set: UNLINK });
    await refreshPlanStatus(tenantId, plan._id);
    return sendBundle(res, req, plan._id);
  },

  // ------------------------------------------------------------ My Todo integration
  addTasks: async (req, res) => {
    const { tenantId, ownerId, timezone } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const result = await addSessionsToTasks({ tenantId, ownerId, timezone, plan, sessionIds: req.validated.body.sessionIds ?? null });
    const sessions = await StudySession.find({ tenantId, plan: plan._id }).select('_id task');
    sendSuccess(res, { tasks: result.tasks.map(mapTask), createdCount: result.createdCount, alreadyLinkedCount: result.alreadyLinkedCount, links: sessions.map((s) => ({ sessionId: String(s._id), taskId: s.task ? String(s.task) : null })) });
  },

  addSessionTask: async (req, res) => {
    const { tenantId, ownerId, timezone } = ctx(req);
    const plan = await findPlan(tenantId, req.validated.params.planId);
    const result = await addSessionsToTasks({ tenantId, ownerId, timezone, plan, sessionIds: [req.validated.params.sessionId] });
    const session = await StudySession.findOne({ _id: req.validated.params.sessionId, tenantId, plan: plan._id });
    const task = session?.task ? await Task.findOne({ _id: session.task, tenantId }) : null;
    res.status(result.createdCount ? 201 : 200).json({ success: true, data: { task: task ? mapTask(task) : null, created: result.createdCount > 0, session: serializeSession(session) } });
  },

  // ------------------------------------------------------------ Statistics
  stats: async (req, res) => {
    const { tenantId, timezone, todayKey } = ctx(req);
    const plans = await StudyPlan.find({ tenantId }).select('title courseName status inputs.examDate');
    const activeIds = plans.filter((p) => p.status === 'active').map((p) => p._id);
    const completedCond = { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] };
    const from = addDaysToKey(todayKey, -13);
    const [byStatus, byType, topicAgg, topics, completedByDay, recent, overdue] = await Promise.all([
      StudySession.aggregate([{ $match: { tenantId } }, { $group: { _id: '$status', count: { $sum: 1 }, minutes: { $sum: '$durationMinutes' }, actual: { $sum: { $ifNull: ['$actualMinutes', 0] } } } }]),
      StudySession.aggregate([{ $match: { tenantId } }, { $group: { _id: '$type', count: { $sum: 1 }, completed: { $sum: completedCond }, minutes: { $sum: '$durationMinutes' } } }]),
      StudySession.aggregate([{ $match: { tenantId, topic: { $ne: null } } }, { $group: { _id: '$topic', total: { $sum: 1 }, completed: { $sum: completedCond } } }]),
      StudyTopic.find({ tenantId }).select('manuallyCompleted'),
      StudySession.aggregate([{ $match: { tenantId, status: 'completed', completedAt: { $gte: new Date(Date.now() - 16 * 86_400_000) } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$completedAt', timezone } }, count: { $sum: 1 }, minutes: { $sum: '$durationMinutes' }, actual: { $sum: { $ifNull: ['$actualMinutes', 0] } } } }]),
      activeIds.length ? StudySession.find({ tenantId, plan: { $in: activeIds }, date: { $gte: addDaysToKey(todayKey, -14), $lt: todayKey } }).select('date status') : [],
      activeIds.length ? StudySession.countDocuments({ tenantId, plan: { $in: activeIds }, status: 'pending', date: { $lt: todayKey } }) : 0,
    ]);
    const status = Object.fromEntries(byStatus.map((x) => [x._id, x]));
    const totalSessions = byStatus.reduce((n, x) => n + x.count, 0);
    const totalMinutes = byStatus.reduce((n, x) => n + x.minutes, 0);
    const completedMinutes = status.completed?.minutes ?? 0;
    const topicStats = new Map(topicAgg.map((x) => [String(x._id), x]));
    const topicsCompleted = topics.filter((t) => { const s = topicStats.get(String(t._id)); return t.manuallyCompleted || (s && s.total > 0 && s.completed === s.total); }).length;
    const dayMap = new Map(completedByDay.map((x) => [x._id, x]));
    const daily = [];
    for (let key = from; key <= todayKey; key = addDaysToKey(key, 1)) daily.push({ date: key, sessions: dayMap.get(key)?.count ?? 0, minutes: dayMap.get(key)?.minutes ?? 0, actualMinutes: dayMap.get(key)?.actual ?? 0 });
    sendSuccess(res, {
      plans: { total: plans.length, active: activeIds.length, completed: plans.filter((p) => p.status === 'completed').length, archived: plans.filter((p) => p.status === 'archived').length, draft: plans.filter((p) => p.status === 'draft').length },
      sessions: { total: totalSessions, completed: status.completed?.count ?? 0, inProgress: status.in_progress?.count ?? 0, remaining: totalSessions - (status.completed?.count ?? 0), overdue },
      time: { estimatedMinutes: totalMinutes, completedMinutes, remainingMinutes: totalMinutes - completedMinutes, actualMinutes: byStatus.reduce((n, x) => n + x.actual, 0) },
      completionPercent: totalMinutes ? Math.round((completedMinutes / totalMinutes) * 100) : 0,
      topics: { total: topics.length, completed: topicsCompleted },
      upcomingExams: plans.filter((p) => p.status === 'active' && p.inputs.examDate >= todayKey).sort((a, b) => a.inputs.examDate.localeCompare(b.inputs.examDate)).slice(0, 5).map((p) => ({ id: String(p._id), title: p.title, courseName: p.courseName, examDate: p.inputs.examDate, daysRemaining: serializePlan(p, todayKey).daysRemaining })),
      consistency: consistencyOf(recent, { todayKey, days: 14, completedDateKeys: [...dayMap.keys()] }),
      daily,
      byType: byType.map((x) => ({ type: x._id, count: x.count, completed: x.completed, minutes: x.minutes })),
      today: todayKey,
    });
  },

  // ------------------------------------------------------------ Super Admin (aggregate usage only)
  adminUsage: async (_req, res) => {
    const bypass = { ownershipGuard: 'bypass:admin-ai-usage-statistics' };
    const since30 = new Date(Date.now() - 30 * 86_400_000);
    const since7 = new Date(Date.now() - 7 * 86_400_000);
    const ok = { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] };
    const err = { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] };
    const [settings, plans, activePlans, sessions, totals, byFeature, errorsByCode, trend, recentErrors] = await Promise.all([
      PlatformSetting.findById('platform').select('ai'),
      StudyPlan.countDocuments({}).setOptions(bypass),
      StudyPlan.countDocuments({ status: 'active' }).setOptions(bypass),
      StudySession.countDocuments({}).setOptions(bypass),
      AiUsage.aggregate([{ $match: {} }, { $group: { _id: null, requests: { $sum: 1 }, success: { $sum: ok }, errors: { $sum: err }, inputTokens: { $sum: '$inputTokens' }, outputTokens: { $sum: '$outputTokens' }, avgLatencyMs: { $avg: '$latencyMs' }, last7Days: { $sum: { $cond: [{ $gte: ['$createdAt', since7] }, 1, 0] } } } }]).option(bypass),
      AiUsage.aggregate([{ $match: {} }, { $group: { _id: '$feature', requests: { $sum: 1 }, errors: { $sum: err } } }]).option(bypass),
      AiUsage.aggregate([{ $match: { status: 'error', createdAt: { $gte: since30 } } }, { $group: { _id: '$errorCode', count: { $sum: 1 } } }, { $sort: { count: -1 } }]).option(bypass),
      AiUsage.aggregate([{ $match: { createdAt: { $gte: since30 } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, requests: { $sum: 1 }, errors: { $sum: err } } }, { $sort: { _id: 1 } }]).option(bypass),
      AiUsage.find({ status: 'error' }).sort({ createdAt: -1 }).limit(10).select('feature errorCode model latencyMs createdAt').setOptions(bypass),
    ]);
    const t = totals[0] ?? { requests: 0, success: 0, errors: 0, inputTokens: 0, outputTokens: 0, avgLatencyMs: 0, last7Days: 0 };
    sendSuccess(res, {
      provider: { ...aiProviderStatus(), enabled: settings?.ai?.enabled !== false, dailyRequestsPerUser: settings?.ai?.dailyRequestsPerUser ?? STUDY_LIMITS.defaultDailyAiRequests },
      studyPlans: { total: plans, active: activePlans, sessions },
      requests: { total: t.requests, success: t.success, errors: t.errors, last7Days: t.last7Days, inputTokens: t.inputTokens, outputTokens: t.outputTokens, avgLatencyMs: Math.round(t.avgLatencyMs ?? 0) },
      byFeature: byFeature.map((x) => ({ feature: x._id, requests: x.requests, errors: x.errors })),
      errorsByCode: errorsByCode.map((x) => ({ code: x._id ?? 'UNKNOWN', count: x.count })),
      trend: trend.map((x) => ({ date: x._id, requests: x.requests, errors: x.errors })),
      recentErrors: recentErrors.map((x) => ({ id: String(x._id), feature: x.feature, code: x.errorCode, model: x.model, latencyMs: x.latencyMs, createdAt: x.createdAt })),
    });
  },
};

