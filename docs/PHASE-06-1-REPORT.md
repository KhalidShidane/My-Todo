# My Todo — Phase 06.1 report: Google Gemini provider

## Summary

The AI Study Planner can now generate plans with Google Gemini as well as Anthropic Claude. Gemini is the default outside production, so a free Gemini API key is enough for real local tests. Claude is unchanged and is still the production default.

## Provider architecture

- `services/ai/aiProvider.js` selects the provider with `resolveProviderName`: `AI_PROVIDER` when set, otherwise `gemini` when `NODE_ENV` is not `production` and `anthropic` in production. It then builds the adapter. A missing key never falls back to another provider; AI actions report `AI_NOT_CONFIGURED`, and the admin status names the missing variable (never its value).
- New `services/ai/gemini.provider.js` uses the official `@google/genai` SDK (3.6.1) with `ai.models.generateContent`. It sends the shared system prompt as `systemInstruction`, the student data as `contents`, `responseMimeType: application/json` with the existing study-plan JSON schema as `responseJsonSchema`, `maxOutputTokens` (capped at Gemini's 65,536), and `thinkingConfig.thinkingLevel`. It reads only non-thought text parts and maps prompt blocks, refusal finish reasons, `MAX_TOKENS`, empty and non-JSON answers, and HTTP errors (400 bad key, 401/403, 404 model, location/precondition, 429 quota, 5xx, 504, timeouts, network) to the existing `AiProviderError` codes with fixed, user-safe messages. Provider error text and keys are never passed on.
- Everything else is shared and unchanged: prompt, background job, full server-side validation of every plan (dates, study weekdays, daily budget, durations, topics, sizes), the single validation retry, rate limits, admin quota and usage logging.
- One shared fix: tokens consumed by an answer that is unusable (invalid JSON, truncated, refused) are now counted in `ai_usage` for both providers. Before, they were dropped.

## Files changed

- **Backend, new:** `src/services/ai/gemini.provider.js`, `tests/geminiProvider.test.js`.
- **Backend, changed:**
  - `src/config/env.js`: `AI_PROVIDER` now accepts `gemini` and is optional; new `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_THINKING_LEVEL`.
  - `src/services/ai/aiProvider.js`: provider selection, Gemini wiring, `keyVariable` in the status.
  - `src/services/ai/errors.js`: optional `usage` on errors.
  - `src/services/ai/anthropic.provider.js`: attaches usage to post-response errors; otherwise unchanged.
  - `src/services/studyPlanner/generation.service.js`: counts usage from failed attempts.
  - Tests: `tests/studyPlanner.unit.test.js` (status shape, usage on errors) and `tests/studyPlanner.integration.test.js` (end-to-end Gemini test).
  - `package.json` and `package-lock.json`: `@google/genai` ^3.6.1.
  - `.env.example`.
- **Frontend, changed:** `src/features/admin/AdminAiPage.jsx`. The setup hint names the missing key variable and explains `AI_PROVIDER`.
- **Docs:** `docs/STUDY-PLANNER.md` (section 1 rewritten: providers, Gemini setup, model choice, free tier, privacy, architecture; limitations; troubleshooting), `backend/API.md`, `README.md`, `docs/SECURITY-ARCHITECTURE.md`, this report.

## Environment variables

| Variable | Value for local Gemini testing |
|---|---|
| `GEMINI_API_KEY` | Your key from Google AI Studio (required) |
| `AI_PROVIDER` | `gemini` (optional; it is already the default when `NODE_ENV` is not `production`) |
| `GEMINI_MODEL` | `gemini-3.8-flash` (default) |
| `GEMINI_THINKING_LEVEL` | `medium` (default; `low` is faster and uses fewer tokens) |

The Claude variables (`ANTHROPIC_API_KEY`, `AI_MODEL`, `AI_EFFORT`, `AI_REFUSAL_FALLBACK`) and the shared variables (`AI_MAX_OUTPUT_TOKENS`, `AI_TIMEOUT_MS`, `AI_RATE_LIMIT_PER_HOUR`) are unchanged.

## Model choice

Default `gemini-3.8-flash`. Google's models and pricing pages (read on 2026-12-01) list it as a **stable** model that is free of charge on the free tier, with structured (JSON schema) output, thinking, a 1,048,576-token input limit and a 65,536-token output limit. It is the newest stable free Flash model, and generating a valid schedule needs the reasoning a Flash model offers.

- Alternatives: `gemini-3.6-flash` (previous generation) and `gemini-3.5-flash-lite` (faster, usually a larger free quota, weaker planning).
- Avoid `gemini-2.5-flash`: it is deprecated and, from 2026-12-01, routed to `gemini-3.5-flash-lite`.

## Verification

| Check | Result |
|---|---|
| Backend lint | Passed |
| Backend tests with a disposable MongoDB database (dropped afterwards) | 75 passed in 10 files |
| Backend tests without a database | 59 passed, 16 integration tests skipped |
| Frontend lint / tests / build | Passed / 10 passed / passed |

New Gemini tests (all mocked; no network, no key):

- **Request shape:** model, system instruction, JSON MIME type and schema, output cap, thinking level. The full study-plan schema is accepted.
- **Real SDK, mocked `fetch`:** confirms the `…/models/gemini-3.8-flash:generateContent` URL, the `x-goog-api-key` header and the `generationConfig` body, and parses the reply and token usage.
- **Invalid responses:** malformed JSON, cut-off JSON, no candidates, `MAX_TOKENS`, `SAFETY`, and a blocked prompt.
- **API failures:** 429, invalid key, 403, 404, unsupported location, other 400, 503, 504, abort and network errors, both through the fake client and as real HTTP errors through the SDK. Mapped messages never contain the key or the provider's text.
- **Provider selection and keys:** development and test default to Gemini, production to Claude; explicit choice wins; a missing key gives "not configured" with no fallback; `none` disables AI; model override; environment validation.
- **Claude still works:** it is built when selected and is the production default.
- **End to end:** a MongoDB test runs the real API and background job through the Gemini adapter. A truncated first answer is retried, the plan passes validation and is saved, and `ai_usage` records provider `gemini`, 2 attempts and tokens from both attempts.

Other checks:

- **Claude regression:** all existing Claude unit and integration tests pass, and the Claude adapter still produces the same streamed request against a local mock of the Messages API.
- **Smoke test:** an isolated API instance (port 5056, throwaway database, no keys) reported `provider: "gemini", configured: false`, returned `503 AI_NOT_CONFIGURED`, and logged no secrets.
- **Your dev data:** the dev API on port 5000 stayed healthy, and no data was written to `my_todo_dev`.

**Not verified:** no real Gemini request was made, because no key is configured. Plan quality and your project's real quota must be checked with your own key.

## Free-tier limitations

- Quotas are set per Google Cloud project, are shown in AI Studio's **Rate limit** page, and can change without notice. Google's docs give no fixed numbers for these models.
- Third-party reports from late 2026 put `gemini-3.8-flash` at about 5 requests per minute and 20 per day, which is unverified. Each plan uses 1–2 requests. The daily quota resets at midnight Pacific time. When it is used up, the planner shows `AI_RATE_LIMITED`.
- Google's pricing page says free-tier content is used to improve Google's products. Use test data, not personal information.
- Availability depends on your country or region. In unsupported locations the planner shows an `AI_BAD_REQUEST` message.
- Long plans (many topics, up to 120 days) can take a minute or more, and use more of the token quota.

## Next steps for a real test

1. Go to <https://aistudio.google.com>, sign in, choose **Get API key**, and create a key.
2. Add `GEMINI_API_KEY=<your key>` to `backend/.env`. Optionally add `AI_PROVIDER=gemini`.
3. Restart the backend (stop and run `npm run dev` again in `backend/`).
4. Open the app, go to **AI Study Planner → Create study plan**, enter a short test course (for example 3 topics and an exam 7–10 days away), and generate.
5. If generation fails, the plan page shows the error; see [STUDY-PLANNER.md §10](STUDY-PLANNER.md) for fixes. Admin → **AI usage** shows the request and any error code.

No real API keys were created, no credits were purchased, and no production secrets were changed.
