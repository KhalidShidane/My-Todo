// Provider-neutral AI error codes and user-safe messages.

export const AI_ERROR_STATUS = {
  AI_NOT_CONFIGURED: 503,
  AI_DISABLED: 503,
  AI_AUTH_FAILED: 502,
  AI_BAD_REQUEST: 502,
  AI_RATE_LIMITED: 429,
  AI_QUOTA_EXCEEDED: 429,
  AI_TIMEOUT: 504,
  AI_UNAVAILABLE: 503,
  AI_NETWORK_ERROR: 503,
  AI_REFUSED: 422,
  AI_OUTPUT_TRUNCATED: 502,
  AI_INVALID_OUTPUT: 502,
};

const MESSAGES = {
  AI_NOT_CONFIGURED: 'AI features are not set up on this server. Ask the administrator to configure an AI provider.',
  AI_DISABLED: 'AI features are currently turned off by the administrator.',
  AI_AUTH_FAILED: 'The AI provider rejected the server\'s API key. Ask the administrator to check the AI API key.',
  AI_BAD_REQUEST: 'The AI provider rejected the request because of the server\'s AI configuration (for example an unknown model). Ask the administrator to check it.',
  AI_RATE_LIMITED: 'Too many AI requests were sent in a short time. Please wait a minute and try again.',
  AI_QUOTA_EXCEEDED: 'The AI usage quota has been used up. On the Gemini free tier it resets daily at midnight Pacific time; otherwise ask the administrator to check billing.',
  AI_TIMEOUT: 'The AI model took too long to respond. Please try again; shorter plans generate faster.',
  AI_UNAVAILABLE: 'The AI models are overloaded or temporarily unavailable. Please try again in a few minutes.',
  AI_NETWORK_ERROR: 'The server could not reach the AI provider. Check the server\'s internet connection and try again.',
  AI_REFUSED: 'The AI declined to create this plan. Try rephrasing your topics or instructions.',
  AI_OUTPUT_TRUNCATED: 'The plan was too large to generate in one go. Try a shorter date range or fewer topics.',
  AI_INVALID_OUTPUT: 'The AI returned a plan that did not pass validation. Please try again.',
};

/** Codes worth another attempt later; configuration and key problems are not. */
export const TRANSIENT_AI_ERRORS = new Set(['AI_RATE_LIMITED', 'AI_TIMEOUT', 'AI_UNAVAILABLE', 'AI_NETWORK_ERROR', 'AI_INVALID_OUTPUT']);

// API keys never appear in provider messages, but redact anything key-shaped before logging anyway.
const KEY_PATTERN = /(AIza[0-9A-Za-z_-]{20,}|AQ\.[0-9A-Za-z_.-]{20,}|sk-ant-[0-9A-Za-z_-]{10,})/g;
export const redactSecrets = (text) => String(text ?? '').replace(KEY_PATTERN, '[REDACTED]');

export class AiProviderError extends Error {
  /**
   * @param {keyof AI_ERROR_STATUS} code
   * @param {{ retryable?: boolean, details?: string[], message?: string, usage?: object|null, diagnostics?: object|null, retryAfterMs?: number|null }} [options]
   * `usage`: tokens consumed when the provider answered but the answer was unusable (counted for quotas and admin stats).
   * `diagnostics`: server-log-only technical details (HTTP status, provider status, model, redacted provider message). Never sent to clients.
   */
  constructor(code, { retryable = false, details = [], message, usage = null, diagnostics = null, retryAfterMs = null } = {}) {
    super(message ?? MESSAGES[code] ?? 'The AI request failed.');
    this.name = 'AiProviderError';
    this.code = code;
    this.status = AI_ERROR_STATUS[code] ?? 502;
    this.retryable = retryable;
    this.details = details;
    this.usage = usage;
    this.diagnostics = diagnostics;
    this.retryAfterMs = retryAfterMs;
  }
}
