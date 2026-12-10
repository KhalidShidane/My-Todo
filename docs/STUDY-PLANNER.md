# AI Study Planner

The AI Study Planner turns a student's course, exam date, topics and available time into a day-by-day study schedule, stores it in MongoDB, and lets the student edit it, track progress, add sessions to My Tasks, and ask the AI to adjust it when circumstances change.

- Frontend: `/study-planner` (list and statistics), `/study-planner/new` (form), `/study-planner/:id` (plan detail). Sidebar entry: **AI Study Planner**.
- Admin: `/admin/ai` (usage) and the **AI features** card in `/admin/settings`.
- Backend: `backend/src/routes/studyPlanner.routes.js`, `controllers/studyPlanner.controller.js`, `services/studyPlanner/*`, `services/ai/*`.

## 1. AI provider configuration

Two providers are supported: **Google Gemini** (`gemini`, has a free tier, the default for local development) and **Anthropic Claude** (`anthropic`, paid, the default in production). AI credentials live only in the API server environment. They are never stored in MongoDB, returned by any endpoint, logged, or bundled into the frontend.

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | unset → `gemini` outside production, `anthropic` in production | `gemini`, `anthropic`, or `none` (disables AI). There is no automatic fallback to another provider: if the selected provider has no key, AI actions report "not configured". |
| `GEMINI_API_KEY` | unset | Gemini API key from Google AI Studio. |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Main Gemini model. |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Comma-separated models tried in order when the main model is overloaded, times out, hits its quota or does not exist (at most 3; empty disables fallback). |
| `GEMINI_TIMEOUT_MS` | `150000` | Deadline per Gemini model attempt (10 s–5 min). Google enforces it server-side and answers `504 DEADLINE_EXCEEDED` when the model is slower. |
| `GEMINI_THINKING_LEVEL` | `medium` | Gemini reasoning depth: `low`, `medium`, `high`. Lower is faster and uses fewer tokens. |
| `ANTHROPIC_API_KEY` | unset | Claude API key (Anthropic Console). |
| `AI_MODEL` | `claude-opus-5-5` | Claude model ID (used only when the provider is `anthropic`). |
| `AI_EFFORT` | `medium` | Claude reasoning effort: `low`, `medium`, `high`, `xhigh`, `max`. |
| `AI_REFUSAL_FALLBACK` | `true` | Claude only: server-side refusal fallback (`server-side-fallback-2026-07-01` beta, `fallbacks: "default"`). Set `false` if your account or platform does not support it. |
| `AI_MAX_OUTPUT_TOKENS` | `48000` | Output ceiling per request (4,000–128,000; Gemini is capped at its 65,536 limit). |
| `AI_TIMEOUT_MS` | `300000` | Claude request timeout (10 s–15 min). |
| `AI_RATE_LIMIT_PER_HOUR` | `20` | Per-user limit on AI endpoints (create, regenerate, adjust), in addition to the admin daily quota. |

When the selected provider has no key, the app runs normally and AI actions answer `503 AI_NOT_CONFIGURED` with a setup message; the admin **AI usage** page names the missing variable.

### Set up Gemini (free tier) for local testing

1. Sign in to [Google AI Studio](https://aistudio.google.com) with a Google account and choose **Get API key**, then create a key (AI Studio creates or uses a Google Cloud project for it). No billing account is needed for the free tier.
2. In `backend/.env`, add `GEMINI_API_KEY=<your key>`. Optionally add `AI_PROVIDER=gemini` to make the choice explicit (it is already the default when `NODE_ENV` is not `production`).
3. Restart the API (`npm run dev` restarts on file changes, but `.env` changes need a restart).
4. Open **AI Study Planner**. The page no longer shows the "not set up" notice, and `GET /api/v1/study-plans/ai-status` returns `configured: true, provider: "gemini"`.

**Model choice.** The default is `gemini-3.6-flash` with `gemini-3.5-flash-lite` as the fallback. Both are stable models offered free of charge with structured (JSON schema) output, thinking and 65,536 output tokens. Measured on 2026-12-01 with a real key and this app's prompt and validator: `gemini-3.6-flash` produced a valid 10-day, 20-session plan in about 20–30 s, and `gemini-3.5-flash-lite` produced valid plans in about 8–12 s with simpler sessions. The newer `gemini-3.8-flash` and `gemini-3.7-flash` answered every request that day with `503 UNAVAILABLE` ("high demand") or a `504` deadline after hanging, so they are not used by default on the free tier. You can still set `GEMINI_MODEL=gemini-3.8-flash`; the fallback then takes over while it is overloaded. Do not use `gemini-2.5-flash`: it is deprecated and, from 2026-12-01, requests to it are routed to `gemini-3.5-flash-lite`. Model availability changes over time; check the [models page](https://ai.google.dev/gemini-api/docs/models) if a model stops working.

**Retries and fallback.** SDK retries are off; the adapter decides per failure. A quick `503` or a network error is retried once on the same model. A `504` deadline, a daily quota (`429` with a per-day quota), a long-hanging failure, or an unknown model (`404`) moves straight to the next fallback model. A short per-minute rate limit waits for Google's suggested delay and retries once. Invalid keys, invalid requests and unsupported locations are never retried. Each failed call is logged at warn level with the HTTP status, Google's status and message, the model and the action taken, with anything key-shaped redacted; the answering fallback model is recorded on the plan (`ai.model`) and in AI usage.

**Free tier limits.** Free-tier quotas are set per Google Cloud project, can change without notice, and are shown in AI Studio (**Rate limit** page); Google's documentation does not publish fixed numbers for these models. Third-party reports from late 2026 put `gemini-3.8-flash` at about 5 requests per minute and 20 per day, and the Flash-Lite models higher. The daily quota resets at midnight Pacific time. One plan generation uses one request, or two when the first answer fails validation. When the quota is used up, the planner shows `AI_RATE_LIMITED` ("usage quota has been reached").

**Privacy on the free tier.** Google's pricing page states that content sent on the free tier is used to improve Google's products (it is not on the paid tier). Do not enter personal or confidential information in plans while using a free key.

### Set up Claude

Create a key in the Anthropic Console, set `ANTHROPIC_API_KEY` and `AI_PROVIDER=anthropic` in `backend/.env` (or in the hosting provider's secret settings; on Render as a `sync: false` variable), then restart the API. Production defaults to Claude when `AI_PROVIDER` is not set.

**Admin controls** (`/admin/settings` → *AI features*, stored in `platform_settings.ai`): turn AI generation on or off for everyone, and set the number of AI requests each user may make per 24 hours (default 30). Every create, regenerate and adjust request counts, whether it succeeds or fails.

### Provider architecture

The planner depends only on `services/ai/aiProvider.js`. It selects the provider (`resolveProviderName`), builds the adapter for it, and exposes one contract: `generateJson({ system, user, schema }) → { data, model, usage }`, with failures raised as `AiProviderError` carrying a stable code and a user-safe message. Everything else (prompt, background job, validation of every plan, the single validation retry, rate limits, quotas and usage logging) is shared by both providers.

| Adapter | SDK and call | Structured output | Reasoning |
|---|---|---|---|
| `gemini.provider.js` | `@google/genai`, `ai.models.generateContent` | `responseMimeType: application/json` + `responseJsonSchema` | `thinkingConfig.thinkingLevel` |
| `anthropic.provider.js` | `@anthropic-ai/sdk`, streamed `beta.messages` | `output_config.format` (JSON schema) | adaptive thinking + `output_config.effort` |

To add another provider, write an adapter with the same contract, register it in `buildProvider` and `PROVIDER_KEY_VARIABLE`, and add its name to `AI_PROVIDER` in `config/env.js`.

## 2. How generation works

1. The form is validated in the browser and again by the API (Zod schema plus date/capacity rules that depend on the user's time zone).
2. The API checks AI availability (configured, enabled by admin, daily quota), creates the plan and its topics, marks it `generation.state = running`, answers `202`, and runs the AI job in the background. The page polls every 3 seconds.
3. The prompt contains fixed instructions and the student's data as JSON inside a `<student_data>` block, including the exact list of allowed study dates. The model is told to treat that block as data only; `<` and `>` in student text are neutralised so it cannot close the block.
4. The provider returns JSON constrained to a schema (structured output). The server then validates every rule itself: dates must be allowed study dates (selected weekdays, from the start date to the day before the exam), each day must fit the daily time budget (with fixed sessions counted), durations must be 5–300 whole minutes, topics must match the plan's topics, and the plan must not be empty. Text is length-limited and stripped of control characters.
5. If the response is malformed or breaks a rule, the job retries once and sends the validation errors back to the model. If the second response also fails, the job fails with `AI_INVALID_OUTPUT` and nothing is saved.
6. Valid output is saved in a transaction (when MongoDB supports it): sessions, topic descriptions/difficulty/order, day goals, summary and recommendations.

AI text is stored and rendered as plain text. It is never executed and never used as a database query.

### Regenerate

Rebuilds the remaining schedule from the current inputs, after a confirmation dialog. Always kept: completed and in-progress sessions, and sessions linked to My Tasks (linked tasks are never deleted). Kept by default ("Keep sessions I edited, added or wrote notes on"): user-edited sessions, user-added sessions, and sessions with notes. Kept sessions are sent to the AI as fixed time so new sessions fit around them.

### Adjust my study plan

The student describes what changed (for example "I missed three days" or "I only have one hour a day now") and may change the exam date, daily time or study days. The AI proposes replacements for the replaceable sessions (same rules as regenerate). The proposal is stored on the server as `pendingAdjustment` and shown as a preview: sessions replaced, new sessions, minutes per day before and after, and input changes. Nothing changes until **Apply changes**. A proposal expires after 24 hours and is rejected (`409 ADJUSTMENT_STALE`) if the sessions it would replace were changed in the meantime.

### Reschedule missed sessions (no AI)

Moves pending sessions dated before today to the next study days that still have room in the daily budget, keeping their order. If every remaining day is full, the session goes to the least-loaded day and the response reports it as overflow.

## 3. Progress and statistics

All progress is derived from stored sessions, so it cannot drift:

- **Session status:** `pending`, `in_progress`, `completed` (`completedAt` and `startedAt` are kept in sync). Optional `actualMinutes` records the time actually spent.
- **Topic status:** `completed` if marked complete manually or all its sessions are completed; `in_progress` if any session is started or completed; otherwise `not_started`. Progress is completed minutes ÷ planned minutes.
- **Plan progress:** completed minutes ÷ planned minutes (a 90-minute session counts more than a 10-minute one). A plan becomes `completed` automatically when every session is done and returns to `active` if one is reopened.
- **Statistics** (`GET /study-plans/stats`): plan counts by status, sessions (total, completed, in progress, remaining, missed), planned/completed/remaining/logged minutes, completion percentage, topics completed, the next five exams, daily completed minutes for 14 days, sessions by type, and **consistency**: of the past 14 days that had sessions scheduled, the share where all of them were completed.

## 4. My Todo task integration

- **Add study plan to My Tasks** adds every unfinished session that is not linked yet; each session card also has **Add to My Tasks**.
- Tasks are created with the normal `Task` model and limits: title from the session, description with course, topic, objectives and activities, notes with the estimated duration, an all-day due date on the session date (user's time zone), the session priority, the `study` tag, and `studyLink { plan, session, topic }`.
- **Duplicates are impossible:** a unique index on `(tenantId, studyLink.session)` rejects a second task for the same session, so repeated or concurrent clicks return the existing task.
- **Synchronisation:** completing, starting or reopening a linked task (single, status or bulk update) updates the session; changing a session's status updates its task. Editing a session's title or date updates the task title and due date. Deleting a task unlinks the session; deleting a session unlinks the task. Deleting a plan asks whether to keep the tasks (unlinked) or delete them.
- The task details page shows **View in study plan** for linked tasks. Task APIs cannot set or change `studyLink`; duplicated and recurring copies are created without it.

## 5. Notifications

The existing scheduler and in-app notifications are reused (respecting each user's notification settings, at most every 15 minutes, deduplicated per day):

| Type | When | Preference |
|---|---|---|
| `study_session` | Unfinished sessions are scheduled today | Due soon |
| `study_overdue` | Pending sessions are dated before today | Overdue |
| `exam_soon` | Exam date is within 3 days (once per exam date) | Due soon |
| `study_plan_completed` | Every session of a plan is completed (once) | Notifications enabled |

## 6. API endpoints

All routes are under `/api/v1`, require authentication, and are resolved within the caller's tenant. Unknown fields are rejected. See [API-SPECIFICATION.md §16](API-SPECIFICATION.md) for the contract.

| Method | Path | Purpose |
|---|---|---|
| GET | `/study-plans/ai-status` | Provider configured/enabled, model, daily limit and usage |
| GET | `/study-plans/stats` | Statistics (section 3) |
| GET | `/study-plans?status&page&limit` | Plan summaries (progress, topics, next session, missed count) |
| POST | `/study-plans` | Create and generate (202; AI rate limited) |
| GET / PATCH / DELETE | `/study-plans/:planId` | Detail bundle; edit plan, inputs, day goals, archive/restore; delete (`taskStrategy=keep\|delete`) |
| POST | `/study-plans/:planId/regenerate` | `{ preserveEdits }` (202; AI rate limited) |
| POST | `/study-plans/:planId/adjust` | `{ request, examDate?, dailyMinutes?, studyDays?, preserveEdits }` (202; AI rate limited) |
| POST / DELETE | `/study-plans/:planId/adjust/apply`, `/study-plans/:planId/adjust` | Apply `{ proposalId }` or discard a proposal |
| POST / PATCH / DELETE | `/study-plans/:planId/topics[/:topicId]` | Add, edit, mark complete (`completed`), delete topics |
| POST | `/study-plans/:planId/sessions` | Add a session |
| PATCH / DELETE | `/study-plans/:planId/sessions/:sessionId` | Edit (title, topic, date, duration, type, priority, objectives, activities, notes, actual minutes) or delete |
| PATCH | `/study-plans/:planId/sessions/:sessionId/status` | `{ status, actualMinutes? }` |
| POST | `/study-plans/:planId/sessions/:sessionId/reschedule` | `{ date }` |
| POST | `/study-plans/:planId/sessions/reorder` | `{ date, sessionIds }` |
| POST | `/study-plans/:planId/sessions/reschedule-missed` | Deterministic catch-up |
| POST | `/study-plans/:planId/tasks` | Add remaining (or `sessionIds`) to My Tasks |
| POST | `/study-plans/:planId/sessions/:sessionId/task` | Add one session to My Tasks (201 created, 200 already linked) |
| GET | `/admin/ai-usage` | Super Admin: provider status, request counts, tokens, latency, errors, trend |

## 7. Data model

New collections (all carry `owner` and immutable `tenantId`, and are protected by the tenant query guard): `study_plans`, `study_topics`, `study_sessions`, `ai_usage`. `tasks` gains `studyLink`; `platform_settings` gains `ai`; `notifications` gains four types and the `study_plan` resource type. Details and indexes: [DATABASE-DESIGN.md §4.9–4.12](DATABASE-DESIGN.md).

Original AI output and user changes are kept apart: each session has `origin` (`ai`/`user`), `userEdited`, and `aiOriginal { title, date, durationMinutes }`, which the UI shows as "Edited" with the original values.

## 8. Limits

| Limit | Value |
|---|---|
| Topics per plan | 40 |
| Plan length (start to exam) | 120 days |
| Sessions per plan | 600 |
| Plans per user | 100 |
| Session length | 5–300 minutes |
| Daily study time | 15–720 minutes |
| AI requests | `AI_RATE_LIMIT_PER_HOUR` per user per hour, and the admin daily quota per 24 hours |

## 9. AI usage and limitations

- Students' course names, topics, instructions and adjustment requests are sent to the configured AI provider. The create form says so. On the Gemini free tier, Google may use this content to improve its products (section 1).
- AI plans can still be imperfect (for example an unrealistic order for a subject the model knows little about). Every part of the plan can be edited, and validation guarantees only structural rules (dates, time budget, durations, topics), not pedagogical quality.
- Generation takes from a few seconds to a few minutes depending on the model, effort and plan length.
- The Super Admin sees only aggregate usage and error codes. `ai_usage` stores no prompts or plan content and expires after 400 days.

## 10. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| "AI features are not set up on this server" (`AI_NOT_CONFIGURED`) | The selected provider's key is missing (`GEMINI_API_KEY` for `gemini`, the default in development; `ANTHROPIC_API_KEY` for `anthropic`), or `AI_PROVIDER=none`. Set the key and restart the API. The admin **AI usage** page names the missing variable. |
| "AI features are currently turned off" (`AI_DISABLED`) | An admin switched AI off in Admin → Settings → AI features. |
| `AI_DAILY_LIMIT` | The admin's per-user daily quota is used up. Raise it in Admin → Settings → AI features, or wait. |
| `AI_RATE_LIMITED` | Too many requests in a short time (the app's hourly limiter `AI_RATE_LIMIT_PER_HOUR`, or Google's per-minute limit). Wait a minute and try again. |
| `AI_QUOTA_EXCEEDED` | The provider quota is used up: on the Gemini free tier the daily quota of every model in the chain (resets at midnight Pacific); for Claude the account's credit or billing. Not retried automatically. |
| `AI_NETWORK_ERROR` | The server could not reach the provider (DNS, connection reset, firewall). Check the API server's internet connection. |
| `AI_AUTH_FAILED` | The provider rejected the key. Check or rotate `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`. |
| `AI_BAD_REQUEST` | Usually an unknown model (`GEMINI_MODEL` or `AI_MODEL`); for Gemini also a project or region where the API is not available; for Claude an account that cannot use the fallback beta (try `AI_REFUSAL_FALLBACK=false`). |
| `AI_TIMEOUT` / `AI_UNAVAILABLE` | Every model in the chain was overloaded (`503`) or too slow (`504` deadline). The warn-level log line `Gemini request failed` shows Google's exact status and message per model. Try again later, add another model to `GEMINI_FALLBACK_MODELS`, or lower `GEMINI_THINKING_LEVEL` / `AI_EFFORT` or shorten the plan. |
| `AI_OUTPUT_TRUNCATED` | The plan exceeded `AI_MAX_OUTPUT_TOKENS`. Raise it, or use fewer topics or a shorter date range. |
| `AI_INVALID_OUTPUT` | Two responses in a row failed validation. Try again; the API log (warn level) lists the first validation messages. |
| Plan stuck on "generating" | A job that outlives three provider timeouts plus two minutes (for example after a server restart) is marked failed automatically the next time the plan is read; then use **Try again**. Run one API process: jobs run inside it. |
| `GENERATION_IN_PROGRESS` | Only one AI job runs per plan. Wait for it to finish. |
| `ADJUSTMENT_STALE` / `ADJUSTMENT_EXPIRED` | The plan changed after the proposal, or 24 hours passed. Request a new adjustment. |
