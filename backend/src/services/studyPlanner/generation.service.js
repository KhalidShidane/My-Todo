import { randomUUID } from 'node:crypto';
import { StudyPlan, StudyTopic, StudySession, AiUsage, PlatformSetting } from '../models.repository.js';
import { getAiProvider, AiProviderError, generationStaleAfterMs } from '../ai/aiProvider.js';
import { ApiError } from '../../utils/ApiError.js';
import { todayRange } from '../../utils/dates.js';
import { logger } from '../../utils/logger.js';
import { withTransaction } from '../../utils/transaction.js';
import { nameKeyOf } from '../../models/plugins.js';
import { STUDY_LIMITS } from '../../config/constants.js';
import { AI_PLAN_JSON_SCHEMA, validateAiPlan } from './aiPlanSchema.js';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompts.js';
import { lastStudyDateOf, planProgress, studyDatesBetween } from './planMath.js';
import { refreshPlanStatus, toObjectId } from './planState.js';

export const FEATURE = { create: 'study_plan_create', regenerate: 'study_plan_regenerate', adjust: 'study_plan_adjust' };
const ADJUSTMENT_TTL_MS = 24 * 60 * 60_000;
const maxKey = (a, b) => (a > b ? a : b);

class GenerationError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/** Throws a user-facing error when AI cannot be used right now (not configured, disabled, quota). */
export async function assertAiAvailable(tenantId) {
  if (!getAiProvider()) throw new AiProviderError('AI_NOT_CONFIGURED');
  const settings = await PlatformSetting.findById('platform').select('ai');
  if (settings?.ai?.enabled === false) throw new AiProviderError('AI_DISABLED');
  const limit = settings?.ai?.dailyRequestsPerUser ?? STUDY_LIMITS.defaultDailyAiRequests;
  const used = await AiUsage.countDocuments({ tenantId, createdAt: { $gte: new Date(Date.now() - 86_400_000) } });
  if (used >= limit) throw new ApiError(429, 'AI_DAILY_LIMIT', `You have used all ${limit} AI requests for the last 24 hours. Please try again later.`);
}

/** Atomically marks the plan as generating; a second concurrent request gets 409. */
export async function claimGeneration(tenantId, planId, feature) {
  const staleBefore = new Date(Date.now() - generationStaleAfterMs());
  const plan = await StudyPlan.findOneAndUpdate(
    { _id: planId, tenantId, $or: [{ 'generation.state': { $ne: 'running' } }, { 'generation.startedAt': { $lt: staleBefore } }] },
    { $set: { generation: { state: 'running', kind: feature, startedAt: new Date(), finishedAt: null, errorCode: null, errorMessage: null } } },
    { returnDocument: 'after' },
  );
  if (!plan) {
    if (await StudyPlan.exists({ _id: planId, tenantId })) throw new ApiError(409, 'GENERATION_IN_PROGRESS', 'The AI is already working on this plan. Please wait for it to finish.');
    throw new ApiError(404, 'NOT_FOUND', 'Study plan not found.');
  }
  return plan;
}

// ---------------------------------------------------------------- Background jobs
const running = new Set();

/** Starts a job without blocking the HTTP response. Errors are recorded on the plan, never thrown. */
export function startGenerationJob(job) {
  const promise = new Promise((resolve) => setImmediate(resolve)).then(() => runGeneration(job)).catch((error) => {
    logger.error({ err: error, planId: String(job.planId) }, 'Study plan generation job crashed');
  }).finally(() => running.delete(promise));
  running.add(promise);
  return promise;
}

/** Test/shutdown helper: resolves when every in-flight generation job has finished. */
export async function waitForGenerationJobs() {
  while (running.size) await Promise.all([...running]);
}

const isPreserved = (s, preserveEdits) => s.status !== 'pending' || Boolean(s.task) || (preserveEdits && (s.userEdited || s.origin === 'user' || Boolean(s.notes?.trim())));

async function recordUsage({ tenantId, ownerId, feature, provider, model, status, errorCode = null, attempts, usage, startedAt }) {
  try {
    await AiUsage.create({ tenantId, owner: ownerId, feature, provider: provider ?? 'none', model: model ?? null, status, errorCode, attempts, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - startedAt });
  } catch (error) {
    logger.error({ err: error.message }, 'Could not record AI usage');
  }
}

/**
 * Runs one AI generation (create / regenerate / adjust) for a claimed plan. Each provider response is
 * validated; a malformed or rule-breaking response is retried once with the validation errors as
 * feedback. Nothing is written unless a response passes validation.
 */
export async function runGeneration({ tenantId, ownerId, planId, feature, timezone, options = {} }) {
  const startedAt = Date.now();
  const provider = getAiProvider();
  const usage = { inputTokens: 0, outputTokens: 0 };
  let attempts = 0;
  let model = provider?.model ?? null;
  try {
    if (!provider) throw new AiProviderError('AI_NOT_CONFIGURED');
    const plan = await StudyPlan.findOne({ _id: planId, tenantId });
    if (!plan) return;
    const todayKey = todayRange(timezone || 'UTC').key;
    const inputs = { ...plan.inputs.toObject(), ...(options.inputsPatch ?? {}) };
    const [topics, sessions] = await Promise.all([
      StudyTopic.find({ tenantId, plan: plan._id }).sort({ order: 1, createdAt: 1 }),
      StudySession.find({ tenantId, plan: plan._id }).sort({ date: 1, order: 1 }),
    ]);
    const firstDate = feature === FEATURE.create ? inputs.startDate : maxKey(inputs.startDate, todayKey);
    const allowedDates = studyDatesBetween(firstDate, lastStudyDateOf(inputs.examDate), inputs.studyDays);
    if (!allowedDates.length) throw new GenerationError('NO_STUDY_DAYS', 'No study days remain before the exam date. Move the exam date or add study days, then try again.');

    const keep = feature === FEATURE.create ? [] : sessions.filter((s) => isPreserved(s, options.preserveEdits !== false));
    const keepIds = new Set(keep.map((s) => String(s._id)));
    const replace = sessions.filter((s) => !keepIds.has(String(s._id)));
    const allowedSet = new Set(allowedDates);
    const reserved = new Map();
    for (const s of keep) if (allowedSet.has(s.date)) reserved.set(s.date, (reserved.get(s.date) ?? 0) + s.durationMinutes);
    const topicName = new Map(topics.map((t) => [String(t._id), t.name]));
    const describe = (s) => ({ date: s.date, title: s.title, durationMinutes: s.durationMinutes, status: s.status, topicName: s.topic ? topicName.get(String(s.topic)) : '' });

    const promptInput = {
      kind: feature === FEATURE.create ? 'create' : feature === FEATURE.regenerate ? 'regenerate' : 'adjust',
      todayKey, plan: { courseName: plan.courseName, inputs }, topics, allowedDates, reservedMinutesByDate: reserved,
      fixedSessions: keep.map(describe), replaceableSessions: replace.map(describe), adjustmentRequest: options.request ?? '',
      progress: feature === FEATURE.create ? null : planProgress(sessions, topics),
    };
    const ctx = { allowedDates, dailyMinutes: inputs.dailyMinutes, topicNames: topics.map((t) => t.name), reservedMinutesByDate: reserved, maxSessions: STUDY_LIMITS.maxSessionsPerPlan - keep.length };

    let result = null;
    let feedback = [];
    while (!result && attempts < 2) {
      attempts += 1;
      try {
        const output = await provider.generateJson({ system: SYSTEM_PROMPT, user: buildUserPrompt({ ...promptInput, feedback }), schema: AI_PLAN_JSON_SCHEMA });
        usage.inputTokens += output.usage?.inputTokens ?? 0;
        usage.outputTokens += output.usage?.outputTokens ?? 0;
        model = output.model ?? model;
        const checked = validateAiPlan(output.data, ctx);
        if (checked.ok) result = checked.plan;
        else feedback = checked.errors;
      } catch (error) {
        // Tokens spent on an answered-but-unusable response still count toward usage.
        if (error instanceof AiProviderError && error.usage) { usage.inputTokens += error.usage.inputTokens ?? 0; usage.outputTokens += error.usage.outputTokens ?? 0; }
        if (error instanceof AiProviderError && error.code === 'AI_INVALID_OUTPUT' && attempts < 2) { feedback = error.details?.length ? error.details : ['Return valid JSON that matches the schema.']; continue; }
        throw error;
      }
    }
    if (!result) throw new AiProviderError('AI_INVALID_OUTPUT', { details: feedback });

    if (feature === FEATURE.adjust) await storeAdjustment({ plan, result, keep, replace, options });
    else await applyGeneratedPlan({ plan, result, topics, keep, replace, feature, providerName: provider.name, model });
    await recordUsage({ tenantId, ownerId, feature, provider: provider.name, model, status: 'success', attempts, usage, startedAt });
  } catch (error) {
    const known = error instanceof AiProviderError || error instanceof GenerationError || error instanceof ApiError;
    if (!known) logger.error({ err: error, planId: String(planId) }, 'Study plan generation failed');
    else if (error instanceof AiProviderError) logger.warn({ code: error.code, planId: String(planId), attempts, ...(error.diagnostics ?? {}), details: error.details?.slice(0, 5) }, 'AI generation failed');
    if (attempts > 0) await recordUsage({ tenantId, ownerId, feature, provider: provider?.name, model, status: 'error', errorCode: error.code ?? 'INTERNAL_ERROR', attempts, usage, startedAt });
    await StudyPlan.updateOne({ _id: planId, tenantId }, { $set: {
      'generation.state': 'failed', 'generation.finishedAt': new Date(), 'generation.errorCode': known ? error.code : 'INTERNAL_ERROR',
      'generation.errorMessage': (known ? error.message : 'Something went wrong while generating the plan. Please try again.').slice(0, 300),
    } });
  }
}

function sessionDocs({ plan, days, topicIdByKey, keep }) {
  const nextOrder = new Map();
  for (const s of keep) nextOrder.set(s.date, Math.max(nextOrder.get(s.date) ?? 0, s.order + 1));
  const docs = [];
  for (const day of days) {
    for (const s of day.sessions) {
      const order = nextOrder.get(day.date) ?? 0;
      nextOrder.set(day.date, order + 1);
      docs.push({
        owner: plan.owner, tenantId: plan.tenantId, plan: plan._id, topic: s.topic ? topicIdByKey.get(nameKeyOf(s.topic)) ?? null : null,
        title: s.title, description: s.description, objectives: s.objectives, activities: s.activities, date: day.date, order,
        durationMinutes: s.durationMinutes, type: s.type, priority: s.priority, status: 'pending', origin: 'ai',
        aiOriginal: { title: s.title, date: day.date, durationMinutes: s.durationMinutes },
      });
    }
  }
  return docs;
}

function mergeDays(existingDays, newDays, allDates) {
  const goals = new Map((existingDays ?? []).map((d) => [d.date, d.goal]));
  for (const d of newDays) goals.set(d.date, d.goal);
  return [...new Set(allDates)].sort().map((date) => ({ date, goal: goals.get(date) ?? '' }));
}

async function applyGeneratedPlan({ plan, result, topics, keep, replace, feature, providerName, model }) {
  const tenantId = plan.tenantId;
  const topicIdByKey = new Map(topics.map((t) => [t.nameKey, t._id]));
  const docs = sessionDocs({ plan, days: result.days, topicIdByKey, keep });
  const order = new Map(result.topics.map((t, i) => [nameKeyOf(t.name), i]));
  const topicOps = topics.map((t) => {
    const ai = result.topics.find((x) => nameKeyOf(x.name) === t.nameKey);
    const set = {};
    if (ai && (feature === FEATURE.create || !t.description)) set.description = ai.description;
    if (ai && feature === FEATURE.create) { set.difficulty = ai.difficulty; set.priority = ai.priority; set.order = order.get(t.nameKey) ?? t.order; }
    return Object.keys(set).length ? { updateOne: { filter: { _id: t._id, tenantId }, update: { $set: set } } } : null;
  }).filter(Boolean);
  const allDates = [...keep.map((s) => s.date), ...docs.map((d) => d.date)];
  const set = {
    overview: { summary: result.summary, recommendations: result.recommendations },
    days: mergeDays(plan.days, result.days, allDates),
    'ai.provider': providerName, 'ai.model': model, 'ai.generatedAt': new Date(),
    generation: { state: 'idle', kind: feature, startedAt: plan.generation?.startedAt ?? null, finishedAt: new Date(), errorCode: null, errorMessage: null },
    pendingAdjustment: null,
  };
  if (plan.status === 'draft') set.status = 'active';
  if (plan.status === 'completed' && docs.length) { set.status = 'active'; set.completedAt = null; }
  if (feature === FEATURE.create && !plan.userModifiedAt && result.title && plan.title === plan.courseName) set.title = result.title;

  await withTransaction(async (session) => {
    const opts = session ? { session } : {};
    if (replace.length) await StudySession.deleteMany({ tenantId, plan: plan._id, _id: { $in: replace.map((s) => s._id) } }, opts);
    if (topicOps.length) await StudyTopic.bulkWrite(topicOps, opts);
    if (docs.length) await StudySession.insertMany(docs, opts);
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, { $set: set, $inc: { 'ai.generationCount': 1 } }, opts);
  });
  await refreshPlanStatus(tenantId, plan._id);
}

/** Saves an AI adjustment as a preview. Nothing in the schedule changes until the user applies it. */
async function storeAdjustment({ plan, result, keep, replace, options }) {
  const before = new Map();
  for (const s of replace) { const e = before.get(s.date) ?? { count: 0, minutes: 0 }; e.count += 1; e.minutes += s.durationMinutes; before.set(s.date, e); }
  const after = new Map(result.days.map((d) => [d.date, { count: d.sessions.length, minutes: d.sessions.reduce((n, s) => n + s.durationMinutes, 0) }]));
  const byDate = [...new Set([...before.keys(), ...after.keys()])].sort().map((date) => ({
    date, beforeCount: before.get(date)?.count ?? 0, beforeMinutes: before.get(date)?.minutes ?? 0, afterCount: after.get(date)?.count ?? 0, afterMinutes: after.get(date)?.minutes ?? 0,
  }));
  const proposal = {
    id: randomUUID(),
    request: options.request ?? '',
    inputsPatch: options.inputsPatch ?? {},
    preserveEdits: options.preserveEdits !== false,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + ADJUSTMENT_TTL_MS),
    summary: result.summary,
    changeSummary: result.changeSummary,
    recommendations: result.recommendations,
    days: result.days,
    replaceSessionIds: replace.map((s) => String(s._id)),
    diff: {
      keptCount: keep.length,
      removedCount: replace.length,
      removedMinutes: replace.reduce((n, s) => n + s.durationMinutes, 0),
      addedCount: result.days.reduce((n, d) => n + d.sessions.length, 0),
      addedMinutes: result.days.reduce((n, d) => n + d.sessions.reduce((m, s) => m + s.durationMinutes, 0), 0),
      byDate,
    },
  };
  await StudyPlan.updateOne({ _id: plan._id, tenantId: plan.tenantId }, { $set: {
    pendingAdjustment: proposal,
    generation: { state: 'idle', kind: FEATURE.adjust, startedAt: plan.generation?.startedAt ?? null, finishedAt: new Date(), errorCode: null, errorMessage: null },
  } });
}

/** Applies a stored adjustment preview after the user confirms it. */
export async function applyAdjustment({ tenantId, planId, proposalId }) {
  const plan = await StudyPlan.findOne({ _id: planId, tenantId });
  if (!plan) throw new ApiError(404, 'NOT_FOUND', 'Study plan not found.');
  const proposal = plan.pendingAdjustment;
  if (!proposal || proposal.id !== proposalId) throw new ApiError(404, 'ADJUSTMENT_NOT_FOUND', 'This adjustment is no longer available.');
  if (new Date(proposal.expiresAt) < new Date()) throw new ApiError(409, 'ADJUSTMENT_EXPIRED', 'This adjustment has expired. Please request a new one.');
  if (plan.generation?.state === 'running') throw new ApiError(409, 'GENERATION_IN_PROGRESS', 'The AI is working on this plan. Please wait for it to finish.');

  const replaceIds = proposal.replaceSessionIds.map(toObjectId);
  const current = await StudySession.find({ tenantId, plan: plan._id, _id: { $in: replaceIds } });
  const changed = current.length !== replaceIds.length || current.some((s) => isPreserved(s, proposal.preserveEdits));
  if (changed) throw new ApiError(409, 'ADJUSTMENT_STALE', 'Your plan changed after this adjustment was proposed. Please request a new adjustment.');

  const [topics, keep] = await Promise.all([
    StudyTopic.find({ tenantId, plan: plan._id }),
    StudySession.find({ tenantId, plan: plan._id, _id: { $nin: replaceIds } }),
  ]);
  const docs = sessionDocs({ plan, days: proposal.days, topicIdByKey: new Map(topics.map((t) => [t.nameKey, t._id])), keep });
  const inputs = { ...plan.inputs.toObject(), ...proposal.inputsPatch };
  await withTransaction(async (session) => {
    const opts = session ? { session } : {};
    await StudySession.deleteMany({ tenantId, plan: plan._id, _id: { $in: replaceIds } }, opts);
    if (docs.length) await StudySession.insertMany(docs, opts);
    await StudyPlan.updateOne({ _id: plan._id, tenantId }, {
      $set: {
        inputs,
        days: mergeDays(plan.days, proposal.days, [...keep.map((s) => s.date), ...docs.map((d) => d.date)]),
        'overview.recommendations': proposal.recommendations,
        'ai.generatedAt': new Date(),
        pendingAdjustment: null,
        ...(plan.status === 'completed' && docs.length ? { status: 'active', completedAt: null } : {}),
      },
      $inc: { 'ai.generationCount': 1 },
    }, opts);
  });
  await refreshPlanStatus(tenantId, plan._id);
  return { addedCount: docs.length, removedCount: replaceIds.length, sessionsAfterExam: keep.filter((s) => s.date >= inputs.examDate && s.status !== 'completed').length };
}
