import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai';
import { AiProviderError, redactSecrets } from './errors.js';
import { logger } from '../../utils/logger.js';

/** Gemini models accept at most 65,536 output tokens. */
const GEMINI_MAX_OUTPUT_TOKENS = 65_536;
/** Google rejects request deadlines below 10 seconds. */
const MIN_DEADLINE_MS = 10_000;
const THINKING_LEVELS = { low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };
const REFUSAL_REASONS = new Set(['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'LANGUAGE', 'MODEL_ARMOR']);
const NETWORK_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_SOCKET']);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Parses Google's JSON error body (`{"error":{code,message,status,details}}`) carried in ApiError.message. */
function parseGoogleError(error) {
  try {
    return JSON.parse(error.message)?.error ?? {};
  } catch {
    return { message: error.message };
  }
}

const parseDelay = (value) => {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(String(value ?? ''));
  return match ? Math.ceil(Number(match[1]) * 1000) : null;
};

/**
 * Maps Gemini SDK/HTTP failures to stable provider-neutral codes. User-facing messages are fixed
 * strings; Google's own text only goes into server-side `diagnostics` (redacted).
 */
export function mapGeminiError(error, model = null) {
  if (error instanceof AiProviderError) return error;
  const diagnostics = { provider: 'gemini', model };
  if (error instanceof ApiError || typeof error?.status === 'number') {
    const status = error.status;
    const google = parseGoogleError(error);
    const details = Array.isArray(google.details) ? google.details : [];
    const raw = String(google.message ?? error.message ?? '');
    Object.assign(diagnostics, { httpStatus: status, providerStatus: google.status ?? null, providerMessage: redactSecrets(raw).slice(0, 300) });
    const reason = details.find((d) => d?.reason)?.reason ?? '';
    if (status === 401 || status === 403 || /API_KEY_INVALID|API key/i.test(`${reason} ${raw}`)) return new AiProviderError('AI_AUTH_FAILED', { diagnostics });
    if (status === 429) {
      const quotaIds = details.flatMap((d) => (d?.violations ?? []).map((v) => v.quotaId ?? '')).join(' ');
      const retryAfterMs = parseDelay(details.find((d) => d?.retryDelay)?.retryDelay);
      diagnostics.quotaIds = quotaIds || null;
      if (/PerDay|billing|prepay/i.test(`${quotaIds} ${raw}`)) return new AiProviderError('AI_QUOTA_EXCEEDED', { diagnostics });
      return new AiProviderError('AI_RATE_LIMITED', { retryable: true, diagnostics, retryAfterMs });
    }
    if (status === 400 && /location is not supported|FAILED_PRECONDITION/i.test(`${google.status} ${raw}`)) {
      return new AiProviderError('AI_BAD_REQUEST', { diagnostics, message: 'The Gemini API is not available for this server\'s location or Google project. Ask the administrator to check the AI configuration.' });
    }
    if (status === 404) return new AiProviderError('AI_BAD_REQUEST', { diagnostics, message: 'The configured Gemini model was not found. Ask the administrator to check GEMINI_MODEL.' });
    if (status === 504 || status === 408 || google.status === 'DEADLINE_EXCEEDED') return new AiProviderError('AI_TIMEOUT', { retryable: true, diagnostics });
    if (status >= 500) return new AiProviderError('AI_UNAVAILABLE', { retryable: true, diagnostics });
    return new AiProviderError('AI_BAD_REQUEST', { diagnostics });
  }
  const networkCode = error?.cause?.code ?? error?.code;
  Object.assign(diagnostics, { errorName: error?.name ?? null, errorCode: networkCode ?? null, providerMessage: redactSecrets(error?.message).slice(0, 300) });
  if (error?.name === 'AbortError' || error?.name === 'TimeoutError' || /timed? ?out|aborted|deadline/i.test(String(error?.message ?? ''))) return new AiProviderError('AI_TIMEOUT', { retryable: true, diagnostics });
  if (NETWORK_CODES.has(networkCode) || /fetch failed|network|socket/i.test(String(error?.message ?? ''))) return new AiProviderError('AI_NETWORK_ERROR', { retryable: true, diagnostics });
  return new AiProviderError('AI_UNAVAILABLE', { diagnostics });
}

/**
 * What to do after a failed call to one model:
 * - `same`: retry that model once (quick 5xx, short rate-limit wait, network blip);
 * - `next`: move to the next fallback model (deadline, per-model quota, unknown model, overload after the retry);
 * - `stop`: give up (bad key, bad request, unsupported location): other attempts cannot succeed.
 */
export function failoverAction(error) {
  switch (error.code) {
    case 'AI_UNAVAILABLE': return error.diagnostics?.httpStatus >= 500 ? 'same' : 'stop';
    case 'AI_NETWORK_ERROR': return 'same';
    case 'AI_RATE_LIMITED': return error.retryAfterMs !== null && error.retryAfterMs <= 20_000 ? 'same' : 'next';
    case 'AI_TIMEOUT':
    case 'AI_QUOTA_EXCEEDED': return 'next';
    case 'AI_BAD_REQUEST': return error.diagnostics?.httpStatus === 404 ? 'next' : 'stop';
    default: return 'stop';
  }
}

/** JSON mode normally returns bare JSON; tolerate a Markdown code fence just in case. */
export function stripCodeFence(text) {
  const match = /^\s*```(?:json)?\s*\n?([\s\S]*?)\n?\s*```\s*$/i.exec(text);
  return match ? match[1] : text;
}

/**
 * Google Gemini adapter (official `@google/genai` SDK, `models.generateContent`). Uses JSON
 * structured output constrained by the caller's JSON schema (`responseJsonSchema`), a system
 * instruction and a configurable thinking level. Free-tier models are often overloaded, so each
 * request walks the model chain (primary, then fallbacks) with a bounded per-model deadline and at
 * most one quick retry per model. Same contract as the Claude adapter.
 */
export function createGeminiProvider({ apiKey, model, fallbackModels = [], thinkingLevel = 'medium', maxTokens, timeoutMs, retryDelayMs = 2000, client: injectedClient, fetch: customFetch }) {
  const deadline = Math.max(MIN_DEADLINE_MS, timeoutMs ?? 150_000);
  // SDK retries are off (a retried 504 would double a long wait); retries follow failoverAction().
  const client = injectedClient ?? new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: deadline, retryOptions: { attempts: 1 }, ...(customFetch ? { fetch: customFetch } : {}) },
  });
  const chain = [...new Set([model, ...fallbackModels].filter(Boolean))];

  const callModel = async (modelName, system, user, schema) => {
    for (let attempt = 1; ; attempt += 1) {
      const started = Date.now();
      try {
        return await client.models.generateContent({
          model: modelName,
          contents: user,
          config: {
            systemInstruction: system,
            responseMimeType: 'application/json',
            responseJsonSchema: schema,
            maxOutputTokens: Math.min(maxTokens, GEMINI_MAX_OUTPUT_TOKENS),
            thinkingConfig: { thinkingLevel: THINKING_LEVELS[thinkingLevel] ?? ThinkingLevel.MEDIUM },
          },
        });
      } catch (raw) {
        const error = mapGeminiError(raw, modelName);
        const elapsedMs = Date.now() - started;
        // A slow failure (e.g. a 503 after a long hang) is not worth repeating on the same model.
        let action = failoverAction(error);
        if (action === 'same' && elapsedMs > 20_000) action = 'next';
        logger.warn({ ...error.diagnostics, code: error.code, attempt, elapsedMs, action }, 'Gemini request failed');
        if (action === 'same' && attempt < 2) { await sleep(error.retryAfterMs ?? retryDelayMs); continue; }
        error.failover = action === 'stop' ? 'stop' : 'next';
        throw error;
      }
    }
  };

  return {
    name: 'gemini',
    model,
    models: chain,
    async generateJson({ system, user, schema }) {
      let response;
      let usedModel = model;
      let lastError;
      for (const modelName of chain) {
        try {
          response = await callModel(modelName, system, user, schema);
          usedModel = modelName;
          break;
        } catch (error) {
          lastError = error;
          if (error.failover === 'stop') throw error;
        }
      }
      if (!response) throw lastError;
      if (usedModel !== model) logger.info({ provider: 'gemini', model: usedModel, primary: model }, 'Gemini fallback model answered');

      const meta = response?.usageMetadata ?? {};
      const usage = { inputTokens: meta.promptTokenCount ?? 0, outputTokens: (meta.candidatesTokenCount ?? 0) + (meta.thoughtsTokenCount ?? 0) };
      const diagnostics = { provider: 'gemini', model: usedModel };
      if (response?.promptFeedback?.blockReason) throw new AiProviderError('AI_REFUSED', { usage, diagnostics: { ...diagnostics, blockReason: response.promptFeedback.blockReason } });
      const candidate = response?.candidates?.[0];
      if (!candidate) throw new AiProviderError('AI_INVALID_OUTPUT', { retryable: true, details: ['The response contained no result.'], usage, diagnostics });
      if (candidate.finishReason === 'MAX_TOKENS') throw new AiProviderError('AI_OUTPUT_TRUNCATED', { usage, diagnostics });
      if (REFUSAL_REASONS.has(candidate.finishReason)) throw new AiProviderError('AI_REFUSED', { usage, diagnostics: { ...diagnostics, finishReason: candidate.finishReason } });
      const text = (candidate.content?.parts ?? []).filter((part) => typeof part.text === 'string' && !part.thought).map((part) => part.text).join('');
      let data;
      try {
        data = JSON.parse(stripCodeFence(text));
      } catch {
        throw new AiProviderError('AI_INVALID_OUTPUT', { retryable: true, details: ['The response was not valid JSON.'], usage, diagnostics: { ...diagnostics, textLength: text.length } });
      }
      return { data, model: response.modelVersion ?? usedModel, usage };
    },
  };
}
