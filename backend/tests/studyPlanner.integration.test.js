import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { setConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { setAiProviderForTesting, AiProviderError } from '../src/services/ai/aiProvider.js';
import { createGeminiProvider } from '../src/services/ai/gemini.provider.js';
import { waitForGenerationJobs } from '../src/services/studyPlanner/generation.service.js';
import { studyNotifications } from '../src/services/scheduler.service.js';
import { AiUsage, Notification, PlatformSetting, StudySession, Task } from '../src/services/models.repository.js';
import { addDaysToKey, todayRange, weekdayOfKey } from '../src/utils/dates.js';

// End-to-end API tests against a disposable MongoDB database. They run only when TEST_MONGODB_URI
// is set (never point it at real data); the database is dropped afterwards. AI calls go to a
// deterministic fake provider, so no external service or API key is involved.
const uri = process.env.TEST_MONGODB_URI;
const ORIGIN = 'http://localhost:5173';
const today = todayRange('UTC').key;
const examDate = addDaysToKey(today, 8);
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** Builds a valid plan from the prompt data, like a well-behaved model would. */
function fakePlan(data) {
  const dates = data.allowedStudyDates.map((d) => d.slice(0, 10));
  const topics = data.topics.map((t) => t.name);
  let i = 0;
  const days = dates.map((date) => {
    const budget = data.dailyMinutes - (data.reservedMinutesByDate?.[date] ?? 0);
    const minutes = Math.min(45, Math.floor(budget / 2));
    if (minutes < 5) return null;
    return { date, goal: `Goal for ${date}`, sessions: [0, 1].map(() => { const topic = topics[i % topics.length]; i += 1; return { title: `Work on ${topic} #${i}`, topic, description: 'Read and practise.', objectives: ['Understand it'], activities: ['Solve 5 problems'], durationMinutes: minutes, type: 'learning', priority: 'medium' }; }) };
  }).filter(Boolean);
  return { title: `${data.course} plan`, summary: 'Plan summary.', changeSummary: data.task.startsWith('Adjust') ? 'Moved sessions.' : '', recommendations: ['Sleep well', 'Practise daily', 'Review mistakes'], topics: topics.map((name) => ({ name, description: `About ${name}`, difficulty: 'medium', priority: 'high' })), days };
}

const fake = {
  name: 'fake', model: 'fake-model', script: [], calls: [],
  async generateJson({ user }) {
    this.calls.push(user);
    const data = JSON.parse(/<student_data>\n([\s\S]*?)\n<\/student_data>/.exec(user)[1]);
    const step = this.script.shift() ?? 'ok';
    if (step === 'invalid-json') throw new AiProviderError('AI_INVALID_OUTPUT', { retryable: true, details: ['The response was not valid JSON.'] });
    if (step === 'bad-dates') return { data: { ...fakePlan(data), days: [{ date: '1999-01-01', goal: '', sessions: [] }] }, model: this.model, usage: { inputTokens: 5, outputTokens: 5 } };
    if (step === 'unavailable') throw new AiProviderError('AI_UNAVAILABLE');
    if (step === 'slow') await new Promise((resolve) => setTimeout(resolve, 300));
    return { data: fakePlan(data), model: this.model, usage: { inputTokens: 100, outputTokens: 200 } };
  },
};

const planBody = (over = {}) => ({ courseName: 'Calculus', examDate, topics: [{ name: 'Limits' }, { name: 'Derivatives' }, { name: 'Integration' }], dailyMinutes: 90, studyDays: ALL_DAYS, knowledgeLevel: 'beginner', goal: 'high_grade', difficultTopics: ['Derivatives'], ...over });

describe.skipIf(!uri)('AI Study Planner API (MongoDB integration)', () => {
  let app;
  const users = {};

  async function signUp(key) {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/register').set('Origin', ORIGIN).send({ name: `User ${key}`, email: `${key}-${Date.now()}@example.com`, password: 'secure-pass-123', timezone: 'UTC' });
    expect(res.status).toBe(201);
    const api = (method, path) => agent[method](`/api/v1${path}`).set('Origin', ORIGIN);
    users[key] = { agent, api, id: res.body.data.id };
    return users[key];
  }
  async function createPlan(user, body = planBody()) {
    const res = await user.api('post', '/study-plans').send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(202);
    await waitForGenerationJobs();
    return (await user.api('get', `/study-plans/${res.body.data.plan.id}`)).body.data;
  }

  beforeAll(async () => {
    setConfig({
      NODE_ENV: 'test', PORT: 0, MONGODB_URI: uri, JWT_ACCESS_SECRET: 'x'.repeat(64), JWT_ISSUER: 'test', JWT_AUDIENCE: 'test', ACCESS_TOKEN_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 7, REFRESH_TOKEN_REMEMBER_TTL_DAYS: 30, BCRYPT_COST: 4, CLIENT_URL: ORIGIN, CORS_ORIGINS: [ORIGIN], COOKIE_SECURE: false,
      TRUST_PROXY: 0, RATE_LIMIT_ENABLED: true, AI_PROVIDER: 'anthropic', AI_TIMEOUT_MS: 60000, AI_RATE_LIMIT_PER_HOUR: 30,
    });
    await mongoose.connect(uri);
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
    app = createApp();
    setAiProviderForTesting(fake);
    await signUp('a');
    await signUp('b');
  });

  afterAll(async () => {
    setAiProviderForTesting(undefined);
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  it('explains when no AI provider is configured and creates nothing', async () => {
    setAiProviderForTesting(null);
    const res = await users.a.api('post', '/study-plans').send(planBody());
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    const status = await users.a.api('get', '/study-plans/ai-status');
    expect(status.body.data).toMatchObject({ configured: false, enabled: true });
    expect((await users.a.api('get', '/study-plans')).body.data).toHaveLength(0);
    setAiProviderForTesting(fake);
  });

  it('validates impossible dates and unknown fields with field-level errors', async () => {
    const past = await users.a.api('post', '/study-plans').send(planBody({ examDate: addDaysToKey(today, -1) }));
    expect(past.status).toBe(400);
    expect(past.body.error.details.map((d) => d.field)).toContain('examDate');
    const tooLong = await users.a.api('post', '/study-plans').send(planBody({ examDate: addDaysToKey(today, 200) }));
    expect(tooLong.status).toBe(400);
    const smuggled = await users.a.api('post', '/study-plans').send({ ...planBody(), owner: users.b.id });
    expect(smuggled.status).toBe(400);
  });

  let plan;
  it('generates, validates and persists a schedule within the student constraints', async () => {
    fake.calls = [];
    plan = await createPlan(users.a);
    expect(plan.plan.status).toBe('active');
    expect(plan.plan.generation.state).toBe('idle');
    expect(plan.plan.title).toBe('Calculus plan');
    expect(plan.sessions.length).toBeGreaterThan(4);
    const allowed = new Set(Array.from({ length: 8 }, (_, i) => addDaysToKey(today, i)));
    for (const day of plan.days) {
      expect(allowed.has(day.date)).toBe(true);
      expect(day.totalMinutes).toBeLessThanOrEqual(90);
      expect(day.dayNumber).toBeGreaterThan(0);
    }
    expect(plan.sessions.every((s) => s.origin === 'ai' && s.aiOriginal.title === s.title && s.status === 'pending')).toBe(true);
    expect(plan.topics.map((t) => t.description)).toEqual(['About Limits', 'About Derivatives', 'About Integration']);
    expect(plan.progress).toMatchObject({ percent: 0, totalTopics: 3, completedTopics: 0 });
    expect(fake.calls[0]).toContain('"difficultTopics"');
    const usage = await AiUsage.find({ tenantId: { $exists: true } }).setOptions({ ownershipGuard: 'bypass:test' });
    expect(usage.at(-1)).toMatchObject({ status: 'success', feature: 'study_plan_create', inputTokens: 100, outputTokens: 200, attempts: 1 });
  });

  it('retries once after malformed or rule-breaking AI output', async () => {
    fake.script = ['invalid-json'];
    const retried = await createPlan(users.a, planBody({ courseName: 'Physics' }));
    expect(retried.plan.status).toBe('active');
    fake.script = ['bad-dates'];
    const fixed = await createPlan(users.a, planBody({ courseName: 'Chemistry' }));
    expect(fixed.sessions.length).toBeGreaterThan(0);
    expect(fake.calls.at(-1)).toContain('rejected by validation');
  });

  it('records a failed generation without saving partial data', async () => {
    fake.script = ['invalid-json', 'invalid-json'];
    const failed = await createPlan(users.a, planBody({ courseName: 'Biology' }));
    expect(failed.plan.status).toBe('draft');
    expect(failed.plan.generation).toMatchObject({ state: 'failed', errorCode: 'AI_INVALID_OUTPUT' });
    expect(failed.sessions).toHaveLength(0);
    fake.script = ['unavailable'];
    const res = await users.a.api('post', `/study-plans/${failed.plan.id}/regenerate`).send({});
    expect(res.status).toBe(202);
    await waitForGenerationJobs();
    const after = (await users.a.api('get', `/study-plans/${failed.plan.id}`)).body.data;
    expect(after.plan.generation.errorCode).toBe('AI_UNAVAILABLE');
    await users.a.api('post', `/study-plans/${failed.plan.id}/regenerate`).send({});
    await waitForGenerationJobs();
    expect((await users.a.api('get', `/study-plans/${failed.plan.id}`)).body.data.plan.status).toBe('active');
  });

  it('isolates plans, sessions, topics and tasks between tenants', async () => {
    const { b } = users;
    const id = plan.plan.id, sessionId = plan.sessions[0].id, topicId = plan.topics[0].id;
    for (const [method, path, body] of [
      ['get', `/study-plans/${id}`], ['patch', `/study-plans/${id}`, { title: 'Mine now' }], ['delete', `/study-plans/${id}`],
      ['post', `/study-plans/${id}/regenerate`, {}], ['post', `/study-plans/${id}/adjust`, { request: 'I missed three days' }],
      ['patch', `/study-plans/${id}/sessions/${sessionId}/status`, { status: 'completed' }], ['patch', `/study-plans/${id}/sessions/${sessionId}`, { title: 'x' }],
      ['patch', `/study-plans/${id}/topics/${topicId}`, { completed: true }], ['post', `/study-plans/${id}/tasks`, {}], ['post', `/study-plans/${id}/sessions/${sessionId}/task`, {}],
    ]) {
      const res = await b.api(method, path).send(body);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    const own = await createPlan(b, planBody({ courseName: 'History', topics: [{ name: 'Rome' }], difficultTopics: [] }));
    const crossSession = await b.api('patch', `/study-plans/${own.plan.id}/sessions/${sessionId}/status`).send({ status: 'completed' });
    expect(crossSession.status).toBe(404);
    const crossTopic = await b.api('patch', `/study-plans/${own.plan.id}/sessions/${own.sessions[0].id}`).send({ topicId });
    expect(crossTopic.status).toBe(404);
    expect((await b.api('get', '/study-plans')).body.data.map((p) => p.courseName)).toEqual(['History']);
    expect((await b.api('get', '/study-plans/stats')).body.data.plans.total).toBe(1);
    const unchanged = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    expect(unchanged.sessions[0].status).toBe('pending');
    expect(unchanged.plan.title).toBe('Calculus plan');
  });

  it('generates a validated plan through the Gemini adapter (mocked SDK client, with one retry)', async () => {
    const replies = [];
    const geminiClient = { models: { async generateContent({ contents, config }) {
      const data = JSON.parse(/<student_data>\n([\s\S]*?)\n<\/student_data>/.exec(contents)[1]);
      expect(config).toMatchObject({ responseMimeType: 'application/json', systemInstruction: expect.stringContaining('strictly as data') });
      const text = replies.length === 0 ? '{"title": "trunc' : JSON.stringify(fakePlan(data));
      replies.push(text);
      return { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 70 }, modelVersion: 'gemini-3.8-flash' };
    } } };
    setAiProviderForTesting(createGeminiProvider({ apiKey: 'unused', model: 'gemini-3.8-flash', maxTokens: 48000, timeoutMs: 10000, client: geminiClient }));
    const bundle = await createPlan(users.b, planBody({ courseName: 'Geometry', topics: [{ name: 'Angles' }, { name: 'Triangles' }], difficultTopics: [] }));
    setAiProviderForTesting(fake);
    expect(replies).toHaveLength(2);
    expect(bundle.plan).toMatchObject({ status: 'active', ai: { provider: 'gemini', model: 'gemini-3.8-flash' } });
    expect(bundle.sessions.length).toBeGreaterThan(0);
    for (const day of bundle.days) expect(day.totalMinutes).toBeLessThanOrEqual(90);
    const usage = await AiUsage.findOne({ provider: 'gemini' }).setOptions({ ownershipGuard: 'bypass:test' });
    expect(usage).toMatchObject({ status: 'success', attempts: 2, inputTokens: 100, outputTokens: 140, model: 'gemini-3.8-flash' });
  });

  it('completes sessions and derives topic and plan progress', async () => {
    const s = plan.sessions[0];
    const res = await users.a.api('patch', `/study-plans/${plan.plan.id}/sessions/${s.id}/status`).send({ status: 'completed', actualMinutes: 50 });
    expect(res.status).toBe(200);
    expect(res.body.data.session).toMatchObject({ status: 'completed', actualMinutes: 50 });
    expect(res.body.data.session.completedAt).toBeTruthy();
    const after = (await users.a.api('get', `/study-plans/${plan.plan.id}`)).body.data;
    expect(after.progress.percent).toBeGreaterThan(0);
    expect(after.progress.actualMinutes).toBe(50);
    expect(after.topics.find((t) => t.id === s.topicId)).toMatchObject({ status: 'in_progress' });
    const topic = after.topics.find((t) => t.id !== s.topicId);
    const manual = await users.a.api('patch', `/study-plans/${plan.plan.id}/topics/${topic.id}`).send({ completed: true });
    expect(manual.body.data.topics.find((t) => t.id === topic.id)).toMatchObject({ status: 'completed', progress: 100 });
    expect(manual.body.data.progress.completedTopics).toBe(1);
  });

  it('adds sessions to My Tasks once, even with repeated and concurrent clicks', async () => {
    const id = plan.plan.id, s = plan.sessions[1];
    const first = await users.a.api('post', `/study-plans/${id}/sessions/${s.id}/task`).send({});
    expect(first.status).toBe(201);
    expect(first.body.data.task).toMatchObject({ title: s.title, status: 'todo', allDay: true, tags: ['study'], studyLink: { planId: id, sessionId: s.id } });
    expect(first.body.data.task.notes).toMatch(/Estimated duration: \d+ minutes/);
    const again = await users.a.api('post', `/study-plans/${id}/sessions/${s.id}/task`).send({});
    expect(again.status).toBe(200);
    expect(again.body.data).toMatchObject({ created: false, task: { id: first.body.data.task.id } });
    const results = await Promise.all([1, 2, 3].map(() => users.a.api('post', `/study-plans/${id}/tasks`).send({})));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const linked = await Task.countDocuments({ tenantId: (await Task.findById(first.body.data.task.id).setOptions({ ownershipGuard: 'bypass:test' })).tenantId, 'studyLink.plan': id });
    const remaining = plan.sessions.filter((x) => x.status !== 'completed' && x.id !== plan.sessions[0].id).length;
    expect(linked).toBe(remaining);
    const repeat = await users.a.api('post', `/study-plans/${id}/tasks`).send({});
    expect(repeat.body.data.createdCount).toBe(0);
  });

  it('keeps linked tasks and sessions in sync in both directions', async () => {
    const id = plan.plan.id;
    let bundle = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    const s = bundle.sessions.find((x) => x.taskId && x.status === 'pending');
    const done = await users.a.api('patch', `/tasks/${s.taskId}/status`).send({ status: 'completed' });
    expect(done.status).toBe(200);
    bundle = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    expect(bundle.sessions.find((x) => x.id === s.id).status).toBe('completed');
    await users.a.api('patch', `/tasks/${s.taskId}/status`).send({ status: 'todo' });
    bundle = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    expect(bundle.sessions.find((x) => x.id === s.id).status).toBe('pending');
    const viaSession = await users.a.api('patch', `/study-plans/${id}/sessions/${s.id}/status`).send({ status: 'in_progress' });
    expect(viaSession.body.data.task).toMatchObject({ id: s.taskId, status: 'in_progress' });
    const bulk = await users.a.api('post', '/tasks/bulk').send({ taskIds: [s.taskId], action: 'status', value: 'completed' });
    expect(bulk.status).toBe(200);
    expect((await StudySession.findOne({ _id: s.id }).setOptions({ ownershipGuard: 'bypass:test' })).status).toBe('completed');
    const edited = await users.a.api('patch', `/study-plans/${id}/sessions/${s.id}`).send({ title: 'Renamed session', durationMinutes: 30 });
    expect(edited.body.data.session).toMatchObject({ userEdited: true, title: 'Renamed session', aiOriginal: { title: s.title } });
    expect(edited.body.data.task.title).toBe('Renamed session');
    const target = bundle.days.at(-1).date;
    const moved = await users.a.api('post', `/study-plans/${id}/sessions/${s.id}/reschedule`).send({ date: target });
    expect(moved.body.data.session.date).toBe(target);
    expect(moved.body.data.task.dueDate.slice(0, 10)).toBe(target);
    const beyond = await users.a.api('post', `/study-plans/${id}/sessions/${s.id}/reschedule`).send({ date: addDaysToKey(examDate, 1) });
    expect(beyond.status).toBe(400);
  });

  it('regenerates while preserving completed work, edits, notes and linked tasks', async () => {
    const id = plan.plan.id;
    const before = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    const free = before.sessions.filter((s) => s.status === 'pending' && !s.taskId && !s.userEdited);
    const noted = before.sessions.find((s) => s.taskId && s.status === 'pending');
    await users.a.api('patch', `/study-plans/${id}/sessions/${noted.id}`).send({ notes: 'My own notes' });
    const kept = before.sessions.filter((s) => !free.some((f) => f.id === s.id)).map((s) => s.id);
    const taskCount = await Task.countDocuments({ tenantId: { $exists: true }, 'studyLink.plan': new mongoose.Types.ObjectId(id) }).setOptions({ ownershipGuard: 'bypass:test' });
    fake.script = ['slow'];
    const res = await users.a.api('post', `/study-plans/${id}/regenerate`).send({ preserveEdits: true });
    expect(res.status).toBe(202);
    expect(res.body.data.plan.generation.state).toBe('running');
    const busy = await users.a.api('post', `/study-plans/${id}/regenerate`).send({});
    expect(busy.status).toBe(409);
    await waitForGenerationJobs();
    const after = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    for (const keptId of kept) expect(after.sessions.some((s) => s.id === keptId)).toBe(true);
    expect(after.sessions.find((s) => s.id === noted.id).notes).toBe('My own notes');
    expect(await Task.countDocuments({ tenantId: { $exists: true }, 'studyLink.plan': new mongoose.Types.ObjectId(id) }).setOptions({ ownershipGuard: 'bypass:test' })).toBe(taskCount);
    // New AI sessions respect the budget; a day may only exceed it through sessions the user placed there.
    for (const day of after.days) {
      const added = after.sessions.filter((x) => x.date === day.date && !kept.includes(x.id));
      const fixedMinutes = after.sessions.filter((x) => x.date === day.date && kept.includes(x.id)).reduce((n, x) => n + x.durationMinutes, 0);
      if (added.length) expect(day.totalMinutes, day.date).toBeLessThanOrEqual(Math.max(fixedMinutes, Math.round(90 * 1.1) + 5));
    }
    expect(fake.calls.at(-1)).toContain('fixedSessions');
  });

  it('previews AI adjustments, applies them only on confirmation, and rejects stale previews', async () => {
    const id = plan.plan.id;
    const before = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    const res = await users.a.api('post', `/study-plans/${id}/adjust`).send({ request: 'I only have one hour per day now', dailyMinutes: 60 });
    expect(res.status).toBe(202);
    await waitForGenerationJobs();
    const preview = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    expect(preview.plan.pendingAdjustment).toMatchObject({ changeSummary: 'Moved sessions.', inputsPatch: { dailyMinutes: 60 } });
    expect(preview.plan.pendingAdjustment.diff.byDate.length).toBeGreaterThan(0);
    expect(preview.sessions.map((s) => s.id)).toEqual(before.sessions.map((s) => s.id));
    expect(fake.calls.at(-1)).toContain('<adjustment_request>\nI only have one hour per day now');
    const applied = await users.a.api('post', `/study-plans/${id}/adjust/apply`).send({ proposalId: preview.plan.pendingAdjustment.id });
    expect(applied.status).toBe(200);
    expect(applied.body.data.plan.inputs.dailyMinutes).toBe(60);
    expect(applied.body.data.plan.pendingAdjustment).toBeNull();
    const again = await users.a.api('post', `/study-plans/${id}/adjust/apply`).send({ proposalId: preview.plan.pendingAdjustment.id });
    expect(again.status).toBe(404);

    await users.a.api('post', `/study-plans/${id}/adjust`).send({ request: 'My exam was moved earlier' });
    await waitForGenerationJobs();
    const second = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    const replaceable = second.plan.pendingAdjustment.replaceSessionIds[0];
    await users.a.api('patch', `/study-plans/${id}/sessions/${replaceable}/status`).send({ status: 'completed' });
    const stale = await users.a.api('post', `/study-plans/${id}/adjust/apply`).send({ proposalId: second.plan.pendingAdjustment.id });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('ADJUSTMENT_STALE');
    expect((await users.a.api('delete', `/study-plans/${id}/adjust`)).body.data.plan.pendingAdjustment).toBeNull();
  });

  it('reschedules missed sessions without AI', async () => {
    const id = plan.plan.id;
    const bundle = (await users.a.api('get', `/study-plans/${id}`)).body.data;
    const s = bundle.sessions.find((x) => x.status === 'pending');
    await StudySession.updateOne({ _id: s.id }, { $set: { date: addDaysToKey(today, -2) } }).setOptions({ ownershipGuard: 'bypass:test' });
    const res = await users.a.api('post', `/study-plans/${id}/sessions/reschedule-missed`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.rescheduled.moved).toBe(1);
    expect(res.body.data.sessions.find((x) => x.id === s.id).date >= today).toBe(true);
  });

  it('reports statistics from stored data and sends study reminders', async () => {
    const stats = (await users.a.api('get', '/study-plans/stats')).body.data;
    expect(stats.plans.total).toBe(4);
    expect(stats.sessions.completed).toBeGreaterThan(0);
    expect(stats.time.actualMinutes).toBe(50);
    expect(stats.daily).toHaveLength(14);
    expect(stats.daily.at(-1).sessions).toBeGreaterThan(0);
    expect(stats.upcomingExams[0]).toMatchObject({ examDate, daysRemaining: 8 });
    const list = (await users.a.api('get', '/study-plans?status=active')).body.data;
    expect(list[0]).toMatchObject({ progress: { totalTopics: expect.any(Number) } });
    expect(list.find((p) => p.id === plan.plan.id).nextSession).toBeTruthy();
    await studyNotifications(new Date(), { force: true });
    const notes = await Notification.find({ resourceType: 'study_plan' }).setOptions({ ownershipGuard: 'bypass:test' });
    expect(notes.some((n) => n.type === 'study_session')).toBe(true);
    await studyNotifications(new Date(), { force: true });
    expect(await Notification.countDocuments({ resourceType: 'study_plan' }).setOptions({ ownershipGuard: 'bypass:test' })).toBe(notes.length);
  });

  it('deletes a plan while keeping or deleting linked tasks as chosen', async () => {
    const keep = await createPlan(users.a, planBody({ courseName: 'Economics', topics: [{ name: 'Markets' }], difficultTopics: [] }));
    await users.a.api('post', `/study-plans/${keep.plan.id}/tasks`).send({});
    const kept = await users.a.api('delete', `/study-plans/${keep.plan.id}`);
    expect(kept.body.data).toMatchObject({ deleted: true, taskStrategy: 'keep' });
    const tasks = (await users.a.api('get', '/tasks?limit=100')).body.data.filter((t) => t.title.startsWith('Work on Markets'));
    expect(tasks.length).toBe(kept.body.data.affectedTaskCount);
    expect(tasks.every((t) => t.studyLink === null)).toBe(true);
    const removed = await users.a.api('delete', `/study-plans/${plan.plan.id}?taskStrategy=delete`);
    expect(removed.status).toBe(200);
    expect((await users.a.api('get', '/tasks?limit=100')).body.data.some((t) => t.studyLink?.planId === plan.plan.id)).toBe(false);
    expect((await users.a.api('get', `/study-plans/${plan.plan.id}`)).status).toBe(404);
  });

  it('enforces admin AI controls, daily quotas and the hourly AI rate limit', async () => {
    expect((await users.a.api('get', '/admin/ai-usage')).status).toBe(403);
    await PlatformSetting.updateOne({ _id: 'platform' }, { $set: { 'ai.enabled': false } }, { upsert: true });
    expect((await users.b.api('post', '/study-plans').send(planBody())).body.error.code).toBe('AI_DISABLED');
    await PlatformSetting.updateOne({ _id: 'platform' }, { $set: { 'ai.enabled': true, 'ai.dailyRequestsPerUser': 1 } });
    const quota = await users.b.api('post', '/study-plans').send(planBody());
    expect(quota.status).toBe(429);
    expect(quota.body.error.code).toBe('AI_DAILY_LIMIT');
    await PlatformSetting.updateOne({ _id: 'platform' }, { $set: { 'ai.dailyRequestsPerUser': 30 } });
    const codes = [];
    for (let i = 0; i < 30; i += 1) codes.push((await users.b.api('post', '/study-plans').send({ courseName: 'x' })).body.error?.code);
    expect(codes.at(-1)).toBe('AI_RATE_LIMITED');
  });
});

it('keeps the weekday helper aligned with JavaScript dates', () => {
  expect(weekdayOfKey(today)).toBe(new Date(`${today}T00:00:00Z`).getUTCDay());
});
