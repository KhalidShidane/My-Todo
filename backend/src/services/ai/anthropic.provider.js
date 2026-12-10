import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { AiProviderError, redactSecrets } from './errors.js';

/** Maps SDK errors to stable provider-neutral codes (most specific class first). */
export function mapAnthropicError(error, model = null) {
  if (error instanceof AiProviderError) return error;
  const diagnostics = { provider: 'anthropic', model, httpStatus: error?.status ?? null, errorName: error?.constructor?.name ?? null, providerMessage: redactSecrets(error?.message).slice(0, 300) };
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) return new AiProviderError('AI_AUTH_FAILED', { diagnostics });
  if (error instanceof Anthropic.PaymentRequiredError || (error instanceof Anthropic.BadRequestError && /credit balance|billing/i.test(error.message ?? ''))) return new AiProviderError('AI_QUOTA_EXCEEDED', { diagnostics });
  if (error instanceof Anthropic.RateLimitError) return new AiProviderError('AI_RATE_LIMITED', { retryable: true, diagnostics });
  if (error instanceof Anthropic.BadRequestError || error instanceof Anthropic.NotFoundError) return new AiProviderError('AI_BAD_REQUEST', { diagnostics });
  if (error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError) return new AiProviderError('AI_TIMEOUT', { retryable: true, diagnostics });
  if (error instanceof Anthropic.APIConnectionError) return new AiProviderError('AI_NETWORK_ERROR', { retryable: true, diagnostics });
  if (error instanceof Anthropic.InternalServerError) return new AiProviderError('AI_UNAVAILABLE', { retryable: true, diagnostics });
  return new AiProviderError('AI_UNAVAILABLE', { diagnostics });
}

/**
 * Claude adapter. Uses streaming (plans can be long, and streaming avoids HTTP timeouts on large
 * max_tokens), adaptive thinking with a configurable effort, and structured JSON output constrained
 * to the caller's schema. Server-side refusal fallback is enabled by default (AI_REFUSAL_FALLBACK).
 */
export function createAnthropicProvider({ apiKey, model, effort, maxTokens, timeoutMs, refusalFallback, client: injectedClient }) {
  const client = injectedClient ?? new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 2 });
  return {
    name: 'anthropic',
    model,
    async generateJson({ system, user, schema }) {
      const format = jsonSchemaOutputFormat(schema);
      const params = {
        model,
        max_tokens: maxTokens,
        thinking: { type: 'adaptive' },
        output_config: { effort, format: { type: format.type, schema: format.schema } },
        system,
        messages: [{ role: 'user', content: user }],
      };
      if (refusalFallback) {
        params.betas = ['server-side-fallback-2026-07-01'];
        params.fallbacks = 'default';
      }
      let message;
      try {
        message = await client.beta.messages.stream(params).finalMessage();
      } catch (error) {
        throw mapAnthropicError(error, model);
      }
      const usage = { inputTokens: message.usage?.input_tokens ?? 0, outputTokens: message.usage?.output_tokens ?? 0 };
      if (message.stop_reason === 'refusal') throw new AiProviderError('AI_REFUSED', { usage });
      if (message.stop_reason === 'max_tokens') throw new AiProviderError('AI_OUTPUT_TRUNCATED', { usage });
      const text = message.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        throw new AiProviderError('AI_INVALID_OUTPUT', { retryable: true, details: ['The response was not valid JSON.'], usage });
      }
      return {
        data,
        model: message.model ?? model,
        usage,
      };
    },
  };
}
