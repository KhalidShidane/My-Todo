import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@google/genai';
import { createGeminiProvider, failoverAction, mapGeminiError, stripCodeFence } from '../src/services/ai/gemini.provider.js';
import { AiProviderError, aiProviderStatus, generationStaleAfterMs, getAiProvider, resolveProviderName } from '../src/services/ai/aiProvider.js';
import { AI_PLAN_JSON_SCHEMA } from '../src/services/studyPlanner/aiPlanSchema.js';
import { parseEnv, setConfig } from '../src/config/env.js';

// All Gemini calls are mocked: either a fake SDK client, or the real SDK with a mocked fetch.
// No network request is made and no API key is needed.
const FAKE_KEY = 'AIza-test-key-never-sent-anywhere';
const SCHEMA = { type: 'object', properties: { title: { type: 'string' } }, required: ['title'], additionalProperties: false };

const okResponse = (text = '{"title":"Plan"}', over = {}) => ({
  candidates: [{ content: { role: 'model', parts: [{ text: 'thinking…', thought: true }, { text }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 80, thoughtsTokenCount: 40 },
  modelVersion: 'gemini-3.8-flash',
  ...over,
});
const fakeClient = (result, capture = {}) => ({
  models: { generateContent: async (params) => { capture.params = params; if (result instanceof Error) throw result; return result; } },
});
const provider = (result, capture, over = {}) => createGeminiProvider({ apiKey: FAKE_KEY, model: 'gemini-3.8-flash', thinkingLevel: 'medium', maxTokens: 48000, timeoutMs: 10000, retryDelayMs: 0, client: fakeClient(result, capture), ...over });
const run = (result, capture) => provider(result, capture).generateJson({ system: 'sys', user: 'student data', schema: SCHEMA });

describe('Gemini adapter (mocked SDK client)', () => {
  it('requests schema-constrained JSON with a system instruction and thinking level', async () => {
    const capture = {};
    const out = await run(okResponse(), capture);
    expect(out).toEqual({ data: { title: 'Plan' }, model: 'gemini-3.8-flash', usage: { inputTokens: 120, outputTokens: 120 } });
    expect(capture.params).toEqual({
      model: 'gemini-3.8-flash',
      contents: 'student data',
      config: { systemInstruction: 'sys', responseMimeType: 'application/json', responseJsonSchema: SCHEMA, maxOutputTokens: 48000, thinkingConfig: { thinkingLevel: 'MEDIUM' } },
    });
  });

  it('accepts the full study-plan schema and caps output tokens at the Gemini limit', async () => {
    const capture = {};
    await provider(okResponse(), capture, { maxTokens: 128000, thinkingLevel: 'low' }).generateJson({ system: 's', user: 'u', schema: AI_PLAN_JSON_SCHEMA });
    expect(capture.params.config.responseJsonSchema).toBe(AI_PLAN_JSON_SCHEMA);
    expect(capture.params.config.maxOutputTokens).toBe(65536);
    expect(capture.params.config.thinkingConfig.thinkingLevel).toBe('LOW');
  });

  it('rejects malformed, empty, truncated and blocked responses with stable codes', async () => {
    await expect(run(okResponse('not json'))).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT', retryable: true, usage: { inputTokens: 120, outputTokens: 120 } });
    await expect(run(okResponse('{"title":'))).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
    await expect(run({ candidates: [] })).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT', retryable: true });
    await expect(run(okResponse('{"title":"cut', { candidates: [{ content: { parts: [{ text: '{"title":"cut' }] }, finishReason: 'MAX_TOKENS' }] }))).rejects.toMatchObject({ code: 'AI_OUTPUT_TRUNCATED' });
    await expect(run({ candidates: [{ content: { parts: [] }, finishReason: 'SAFETY' }] })).rejects.toMatchObject({ code: 'AI_REFUSED', status: 422 });
    await expect(run({ promptFeedback: { blockReason: 'PROHIBITED_CONTENT' } })).rejects.toMatchObject({ code: 'AI_REFUSED' });
  });

  it('maps API failures to safe messages that never echo provider text or keys', async () => {
    const cases = [
      [new ApiError({ status: 429, message: `RESOURCE_EXHAUSTED quota for key ${FAKE_KEY}` }), 'AI_RATE_LIMITED', 429],
      [new ApiError({ status: 400, message: 'API key not valid. Please pass a valid API key.' }), 'AI_AUTH_FAILED', 502],
      [new ApiError({ status: 403, message: 'PERMISSION_DENIED' }), 'AI_AUTH_FAILED', 502],
      [new ApiError({ status: 404, message: 'models/gemini-x is not found' }), 'AI_BAD_REQUEST', 502],
      [new ApiError({ status: 400, message: 'FAILED_PRECONDITION: User location is not supported' }), 'AI_BAD_REQUEST', 502],
      [new ApiError({ status: 400, message: 'schema too complex' }), 'AI_BAD_REQUEST', 502],
      [new ApiError({ status: 503, message: 'raw provider text 503' }), 'AI_UNAVAILABLE', 503],
      [new ApiError({ status: 504, message: 'deadline' }), 'AI_TIMEOUT', 504],
      [Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }), 'AI_TIMEOUT', 504],
      [Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }), 'AI_NETWORK_ERROR', 503],
    ];
    for (const [error, code, status] of cases) {
      const mapped = await run(error).catch((e) => e);
      expect(mapped, error.message).toBeInstanceOf(AiProviderError);
      expect(mapped).toMatchObject({ code, status });
      expect(mapped.message).not.toContain(FAKE_KEY);
      expect(mapped.message).not.toContain(error.message);
    }
    const daily = new ApiError({ status: 429, message: JSON.stringify({ error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'quota', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } }) });
    expect(mapGeminiError(daily)).toMatchObject({ code: 'AI_QUOTA_EXCEEDED', message: expect.stringMatching(/free tier/) });
  });
});

describe('Gemini adapter through the real SDK (mocked HTTP)', () => {
  const mockFetch = (status, body, capture) => async (url, init) => {
    capture.url = String(url);
    capture.headers = new Headers(init?.headers);
    capture.body = JSON.parse(init.body);
    capture.calls = (capture.calls ?? 0) + 1;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  };
  const sdkProvider = (status, body, capture) => createGeminiProvider({ apiKey: FAKE_KEY, model: 'gemini-3.8-flash', thinkingLevel: 'high', maxTokens: 48000, timeoutMs: 10000, retryDelayMs: 0, fetch: mockFetch(status, body, capture) });

  it('sends a generateContent request with JSON schema output and parses the reply', async () => {
    const capture = {};
    const out = await sdkProvider(200, okResponse(), capture).generateJson({ system: 'Plan carefully.', user: 'student data', schema: SCHEMA });
    expect(out.data).toEqual({ title: 'Plan' });
    expect(out.usage).toEqual({ inputTokens: 120, outputTokens: 120 });
    expect(capture.url).toMatch(/\/models\/gemini-3\.8-flash:generateContent/);
    expect(capture.headers.get('x-goog-api-key')).toBe(FAKE_KEY);
    expect(capture.body.contents[0].parts[0].text).toBe('student data');
    expect(capture.body.systemInstruction.parts[0].text).toBe('Plan carefully.');
    expect(capture.body.generationConfig).toMatchObject({ responseMimeType: 'application/json', responseJsonSchema: SCHEMA, maxOutputTokens: 48000, thinkingConfig: { thinkingLevel: 'HIGH' } });
  });

  it('turns HTTP errors from the API into provider-neutral errors', async () => {
    const quota = { error: { code: 429, message: 'You exceeded your current quota.', status: 'RESOURCE_EXHAUSTED' } };
    await expect(sdkProvider(429, quota, {}).generateJson({ system: 's', user: 'u', schema: SCHEMA })).rejects.toMatchObject({ code: 'AI_RATE_LIMITED' });
    const badKey = { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } };
    await expect(sdkProvider(400, badKey, {}).generateJson({ system: 's', user: 'u', schema: SCHEMA })).rejects.toMatchObject({ code: 'AI_AUTH_FAILED' });
    const noModel = { error: { code: 404, message: 'models/x is not found', status: 'NOT_FOUND' } };
    await expect(sdkProvider(404, noModel, {}).generateJson({ system: 's', user: 'u', schema: SCHEMA })).rejects.toMatchObject({ code: 'AI_BAD_REQUEST', message: expect.stringMatching(/GEMINI_MODEL/) });
  });
});

describe('AI provider selection', () => {
  afterEach(() => setConfig({ NODE_ENV: 'test' }));

  it('defaults to Gemini outside production and to Claude in production', () => {
    expect(resolveProviderName({ NODE_ENV: 'development' })).toBe('gemini');
    expect(resolveProviderName({ NODE_ENV: 'test' })).toBe('gemini');
    expect(resolveProviderName({ NODE_ENV: 'production' })).toBe('anthropic');
    expect(resolveProviderName({ NODE_ENV: 'development', AI_PROVIDER: 'anthropic' })).toBe('anthropic');
    expect(resolveProviderName({ NODE_ENV: 'production', AI_PROVIDER: 'gemini' })).toBe('gemini');
  });

  it('builds the Gemini provider when selected and its key is present', () => {
    setConfig({ NODE_ENV: 'development', GEMINI_API_KEY: FAKE_KEY, GEMINI_MODEL: 'gemini-3.8-flash' });
    expect(getAiProvider()).toMatchObject({ name: 'gemini', model: 'gemini-3.8-flash' });
    const status = aiProviderStatus();
    expect(status).toEqual({ configured: true, provider: 'gemini', model: 'gemini-3.8-flash', keyVariable: 'GEMINI_API_KEY' });
    expect(JSON.stringify(status)).not.toContain(FAKE_KEY);
    setConfig({ NODE_ENV: 'development', GEMINI_API_KEY: FAKE_KEY, GEMINI_MODEL: 'gemini-3.5-flash-lite' });
    expect(getAiProvider().model).toBe('gemini-3.5-flash-lite');
  });

  it('reports a missing key for the selected provider instead of falling back to another one', () => {
    setConfig({ NODE_ENV: 'development', AI_PROVIDER: 'gemini', ANTHROPIC_API_KEY: 'sk-ant-x' });
    expect(getAiProvider()).toBeNull();
    expect(aiProviderStatus()).toEqual({ configured: false, provider: 'gemini', model: null, keyVariable: 'GEMINI_API_KEY' });
    setConfig({ NODE_ENV: 'development', AI_PROVIDER: 'none', GEMINI_API_KEY: FAKE_KEY });
    expect(getAiProvider()).toBeNull();
    expect(aiProviderStatus()).toMatchObject({ configured: false, provider: null, keyVariable: null });
  });

  it('keeps the Claude provider working when it is selected', () => {
    setConfig({ NODE_ENV: 'development', AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-x', AI_MODEL: 'claude-opus-5-5', GEMINI_API_KEY: FAKE_KEY });
    expect(getAiProvider()).toMatchObject({ name: 'anthropic', model: 'claude-opus-5-5' });
    setConfig({ NODE_ENV: 'production', ANTHROPIC_API_KEY: 'sk-ant-x', AI_MODEL: 'claude-opus-5-5' });
    expect(getAiProvider()).toMatchObject({ name: 'anthropic' });
  });

  it('validates the Gemini environment variables', () => {
    const base = { MONGODB_URI: 'mongodb://x/y', JWT_ACCESS_SECRET: 'a'.repeat(43), CLIENT_URL: 'http://localhost:5173', CORS_ORIGINS: 'http://localhost:5173' };
    const env = parseEnv({ ...base, AI_PROVIDER: '', GEMINI_API_KEY: '  ' });
    expect(env).toMatchObject({ AI_PROVIDER: undefined, GEMINI_API_KEY: undefined, GEMINI_MODEL: 'gemini-3.6-flash', GEMINI_FALLBACK_MODELS: ['gemini-3.5-flash-lite'], GEMINI_TIMEOUT_MS: 150000, GEMINI_THINKING_LEVEL: 'medium' });
    expect(parseEnv({ ...base, GEMINI_FALLBACK_MODELS: ' a , b ,' }).GEMINI_FALLBACK_MODELS).toEqual(['a', 'b']);
    expect(parseEnv({ ...base, GEMINI_FALLBACK_MODELS: '' }).GEMINI_FALLBACK_MODELS).toEqual([]);
    expect(() => parseEnv({ ...base, GEMINI_TIMEOUT_MS: '5000' })).toThrow(/GEMINI_TIMEOUT_MS/);
    expect(parseEnv({ ...base, AI_PROVIDER: 'gemini', GEMINI_THINKING_LEVEL: 'high' })).toMatchObject({ AI_PROVIDER: 'gemini', GEMINI_THINKING_LEVEL: 'high' });
    expect(() => parseEnv({ ...base, AI_PROVIDER: 'openai' })).toThrow(/AI_PROVIDER/);
    expect(() => parseEnv({ ...base, GEMINI_THINKING_LEVEL: 'max' })).toThrow(/GEMINI_THINKING_LEVEL/);
  });
});

describe('Gemini overload handling: retries and model fallback', () => {
  const googleError = (status, providerStatus, extra = {}) => new ApiError({ status, message: JSON.stringify({ error: { code: status, status: providerStatus, message: `${providerStatus} from Google`, ...extra } }) });
  /** Fake client that answers per model from a script: an Error to throw, or a response. */
  const scripted = (script, calls) => ({ models: { async generateContent({ model }) {
    calls.push(model);
    const queue = script[model] ?? [];
    const next = queue.length > 1 ? queue.shift() : queue[0];
    if (next instanceof Error) throw next;
    return next;
  } } });
  const chainProvider = (script, calls, over = {}) => createGeminiProvider({ apiKey: FAKE_KEY, model: 'gemini-3.6-flash', fallbackModels: ['gemini-3.5-flash-lite'], maxTokens: 48000, timeoutMs: 10000, retryDelayMs: 0, client: scripted(script, calls), ...over });
  const go = (p) => p.generateJson({ system: 's', user: 'u', schema: SCHEMA });

  it('falls back to the next model when the primary stays overloaded, and reports the model used', async () => {
    const calls = [];
    const out = await go(chainProvider({ 'gemini-3.6-flash': [googleError(503, 'UNAVAILABLE')], 'gemini-3.5-flash-lite': [okResponse('{"title":"Plan"}', { modelVersion: undefined })] }, calls));
    expect(calls).toEqual(['gemini-3.6-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    expect(out).toMatchObject({ data: { title: 'Plan' }, model: 'gemini-3.5-flash-lite' });
  });

  it('recovers when a quick 503 clears on the retry, without touching the fallback', async () => {
    const calls = [];
    await go(chainProvider({ 'gemini-3.6-flash': [googleError(503, 'UNAVAILABLE'), okResponse()] }, calls));
    expect(calls).toEqual(['gemini-3.6-flash', 'gemini-3.6-flash']);
  });

  it('moves on after a deadline or a daily quota without repeating the slow model', async () => {
    let calls = [];
    await go(chainProvider({ 'gemini-3.6-flash': [googleError(504, 'DEADLINE_EXCEEDED')], 'gemini-3.5-flash-lite': [okResponse()] }, calls));
    expect(calls).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash-lite']);
    calls = [];
    const daily = googleError(429, 'RESOURCE_EXHAUSTED', { details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] });
    await go(chainProvider({ 'gemini-3.6-flash': [daily], 'gemini-3.5-flash-lite': [okResponse()] }, calls));
    expect(calls).toEqual(['gemini-3.6-flash', 'gemini-3.5-flash-lite']);
  });

  it('waits the suggested delay for a short per-minute rate limit and retries the same model', async () => {
    const calls = [];
    const perMinute = googleError(429, 'RESOURCE_EXHAUSTED', { details: [{ violations: [{ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' }] }, { retryDelay: '0s' }] });
    await go(chainProvider({ 'gemini-3.6-flash': [perMinute, okResponse()] }, calls));
    expect(calls).toEqual(['gemini-3.6-flash', 'gemini-3.6-flash']);
  });

  it('never retries or falls back on key or request errors', async () => {
    for (const error of [googleError(400, 'INVALID_ARGUMENT', { message: 'API key not valid. Please pass a valid API key.' }), googleError(403, 'PERMISSION_DENIED'), googleError(400, 'INVALID_ARGUMENT')]) {
      const calls = [];
      const failure = await go(chainProvider({ 'gemini-3.6-flash': [error], 'gemini-3.5-flash-lite': [okResponse()] }, calls)).catch((e) => e);
      expect(calls).toEqual(['gemini-3.6-flash']);
      expect(['AI_AUTH_FAILED', 'AI_BAD_REQUEST']).toContain(failure.code);
    }
  });

  it('reports the last error when every model fails, with server-only diagnostics', async () => {
    const calls = [];
    const failure = await go(chainProvider({ 'gemini-3.6-flash': [googleError(503, 'UNAVAILABLE')], 'gemini-3.5-flash-lite': [googleError(503, 'UNAVAILABLE')] }, calls)).catch((e) => e);
    expect(calls).toHaveLength(4);
    expect(failure).toMatchObject({ code: 'AI_UNAVAILABLE', message: expect.stringMatching(/overloaded/), diagnostics: { provider: 'gemini', model: 'gemini-3.5-flash-lite', httpStatus: 503, providerStatus: 'UNAVAILABLE' } });
    expect(failure.message).not.toMatch(/from Google/);
  });

  it('redacts key-shaped text from diagnostics and keeps the retry table explicit', () => {
    const error = mapGeminiError(new ApiError({ status: 500, message: 'bad AIzaSyA1234567890abcdefghijklmnop and AQ.Ab1234567890abcdefghijklmnopqrst' }));
    expect(error.diagnostics.providerMessage).not.toMatch(/AIzaSy|AQ\.Ab/);
    expect(failoverAction(mapGeminiError(new ApiError({ status: 503, message: '{}' })))).toBe('same');
    expect(failoverAction(mapGeminiError(new ApiError({ status: 504, message: '{}' })))).toBe('next');
    expect(failoverAction(mapGeminiError(new ApiError({ status: 404, message: '{}' })))).toBe('next');
    expect(failoverAction(mapGeminiError(new ApiError({ status: 401, message: '{}' })))).toBe('stop');
    expect(failoverAction(mapGeminiError(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } })))).toBe('same');
  });

  it('accepts JSON wrapped in a Markdown code fence', async () => {
    expect(stripCodeFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripCodeFence('{"a":1}')).toBe('{"a":1}');
    const out = await go(chainProvider({ 'gemini-3.6-flash': [okResponse('```json\n{"title":"Fenced"}\n```')] }, []));
    expect(out.data).toEqual({ title: 'Fenced' });
  });

  it('allows a stuck background job long enough to walk the whole model chain', () => {
    expect(generationStaleAfterMs({ GEMINI_TIMEOUT_MS: 150000, GEMINI_FALLBACK_MODELS: ['a'], AI_TIMEOUT_MS: 300000 })).toBeGreaterThanOrEqual(150000 * 2 * 2);
  });
});
