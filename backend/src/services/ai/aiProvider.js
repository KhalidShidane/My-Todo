import { getConfig } from '../../config/env.js';
import { createAnthropicProvider } from './anthropic.provider.js';
import { createGeminiProvider } from './gemini.provider.js';

/**
 * Provider-neutral AI access. Features (the study planner) depend only on this module:
 *
 *   provider.generateJson({ system, user, schema }) →
 *     { data: object, model: string, usage: { inputTokens: number, outputTokens: number } }
 *
 * and failures are always an AiProviderError with a stable code. To add a provider, write an adapter
 * with the same `generateJson` contract and register it in `buildProvider` below; add its name to
 * AI_PROVIDER in config/env.js. API keys are read from server environment variables only.
 *
 * Providers: `anthropic` (Claude) and `gemini` (Google Gemini). When AI_PROVIDER is not set, local
 * development and tests use Gemini (it has a free tier) and production uses Claude.
 */

export { AiProviderError, AI_ERROR_STATUS } from './errors.js';

let testOverride;
let cached = { key: null, provider: null };

/** Tests (and only tests) may inject a provider; pass undefined to restore normal behaviour. */
export function setAiProviderForTesting(provider) {
  testOverride = provider;
}

export const PROVIDER_KEY_VARIABLE = { anthropic: 'ANTHROPIC_API_KEY', gemini: 'GEMINI_API_KEY' };

/** The selected provider name: AI_PROVIDER when set, otherwise gemini outside production. */
export function resolveProviderName(config) {
  return config.AI_PROVIDER ?? (config.NODE_ENV === 'production' ? 'anthropic' : 'gemini');
}

function buildProvider(name, config) {
  const shared = { maxTokens: config.AI_MAX_OUTPUT_TOKENS ?? 48000, timeoutMs: config.AI_TIMEOUT_MS ?? 300000 };
  if (name === 'anthropic' && config.ANTHROPIC_API_KEY) {
    return createAnthropicProvider({
      ...shared,
      apiKey: config.ANTHROPIC_API_KEY,
      model: config.AI_MODEL ?? 'claude-opus-5-5',
      effort: config.AI_EFFORT ?? 'medium',
      refusalFallback: config.AI_REFUSAL_FALLBACK ?? true,
    });
  }
  if (name === 'gemini' && config.GEMINI_API_KEY) {
    return createGeminiProvider({
      ...shared,
      apiKey: config.GEMINI_API_KEY,
      model: config.GEMINI_MODEL ?? 'gemini-3.6-flash',
      fallbackModels: config.GEMINI_FALLBACK_MODELS ?? ['gemini-3.5-flash-lite'],
      timeoutMs: config.GEMINI_TIMEOUT_MS ?? 150000,
      thinkingLevel: config.GEMINI_THINKING_LEVEL ?? 'medium',
    });
  }
  return null;
}

/** The configured provider, or null when none is configured. Never exposes credentials. */
export function getAiProvider() {
  if (testOverride !== undefined) return testOverride;
  const config = getConfig();
  const name = resolveProviderName(config);
  // In-memory cache key only (never logged or returned).
  const key = [name, config.ANTHROPIC_API_KEY, config.AI_MODEL, config.AI_EFFORT, config.AI_REFUSAL_FALLBACK, config.GEMINI_API_KEY, config.GEMINI_MODEL, String(config.GEMINI_FALLBACK_MODELS), config.GEMINI_TIMEOUT_MS, config.GEMINI_THINKING_LEVEL, config.AI_MAX_OUTPUT_TOKENS, config.AI_TIMEOUT_MS].join('|');
  if (cached.key !== key) cached = { key, provider: buildProvider(name, config) };
  return cached.provider;
}

/**
 * How long a background generation may run before it is treated as interrupted: two validation
 * attempts, each walking the whole Gemini model chain or one Claude request, plus a margin.
 */
export function generationStaleAfterMs(config = getConfig()) {
  const gemini = (config.GEMINI_TIMEOUT_MS ?? 150000) * (1 + (config.GEMINI_FALLBACK_MODELS?.length ?? 1)) * 2;
  const anthropic = (config.AI_TIMEOUT_MS ?? 300000) * 3;
  return Math.max(gemini, anthropic) + 120_000;
}

/** Safe status for the UI and the admin console (no secrets). */
export function aiProviderStatus() {
  const provider = getAiProvider();
  const config = getConfig();
  const name = provider?.name ?? resolveProviderName(config);
  return {
    configured: Boolean(provider),
    provider: name === 'none' ? null : name,
    model: provider?.model ?? null,
    // Name of the environment variable an administrator must set (never its value).
    keyVariable: PROVIDER_KEY_VARIABLE[name] ?? null,
  };
}
