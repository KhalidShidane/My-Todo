# My Todo — Phase 06 completion report: AI Study Planner

## Implemented

- **AI Study Planner** in the authenticated sidebar (`/study-planner`): overview statistics, active/completed/all plan cards (progress, exam date, days left, topics, missed sessions, next session, actions), upcoming exams, daily study-time and session-type charts.
- **Creation form** (`/study-planner/new`): course, exam/target date, optional start date and course difficulty; dynamic topic list with add, remove, reorder, paste-a-list, and "known"/"difficult" flags; daily minutes with presets, study weekdays, preferred time, break length; knowledge level, learning goal (including custom), instructions. Client validation mirrors the server; a live summary shows days until the exam, study days, total time and time per topic, and warns when time is tight.
- **Real AI generation** with a provider-neutral service (`services/ai`) and a Claude adapter on the official `@anthropic-ai/sdk` (streaming, adaptive thinking, configurable effort, structured JSON output, server-side refusal fallback). Generation runs as a background job; the API returns 202 and the page polls. Every response is validated server-side (allowed dates, weekdays, daily budget, durations, topics, sizes); a failing response is retried once with the validation errors, and nothing is saved if it fails again.
- **Plan detail** (`/study-planner/:id`) with Overview, Daily schedule (calendar strip, filters, per-day goals and totals), Topics and Progress tabs; generation and failure banners with retry.
- **Session management:** complete / start / reset (optimistic, with rollback), edit every field, change date, reorder within a day, notes, actual time spent, add and delete sessions, and deterministic rescheduling of missed sessions. "Edited" and "Added by you" markers keep AI output distinct from user changes (`origin`, `userEdited`, `aiOriginal`).
- **Topic progress** derived from sessions (status, percentage, planned vs completed time), plus manual completion, add, edit and delete.
- **Regenerate** (confirmation; always keeps completed, in-progress and task-linked sessions; optionally keeps edited, added and annotated sessions) and **Adjust my study plan** (free-text request plus optional new exam date, daily time and study days; the AI proposal is previewed with a per-day before/after table and applied only on confirmation; stale or expired proposals are rejected).
- **My Todo integration:** "Add study plan to My Tasks" and per-session "Add to My Tasks" through the existing Task model and limits. Duplicate tasks are prevented by a unique database index. Task and session status stay in sync in both directions (single, status and bulk task updates), session date/title edits update the task, deletes unlink instead of deleting, and plan deletion asks whether to keep or delete tasks. Linked tasks show "View in study plan".
- **Statistics** from stored data: plan, session, time and topic totals, completion, upcoming exams, 14-day consistency, daily minutes, session types.
- **Notifications** through the existing scheduler and in-app notifications: today's sessions, missed sessions, exam within 3 days, plan completed; user preferences respected and deduplicated.
- **Admin:** new **AI usage** page (provider status, request counts, errors by code, tokens, latency, 30-day trend; no plan content) and an **AI features** card in platform settings (on/off, requests per user per 24 hours).
- **Security:** authentication, maintenance check and tenant context on every route; tenant-scoped queries and the ownership guard on the four new collections; strict validation; hourly AI rate limit, admin daily quota, one job per plan; prompt-injection fencing; output validation and sanitisation; server-only credentials; metadata-only AI logging.

## Files

**Backend, new:** `models/StudyPlan.js`, `models/StudyTopic.js`, `models/StudySession.js`, `models/AiUsage.js`; `services/ai/aiProvider.js`, `services/ai/anthropic.provider.js`, `services/ai/errors.js`; `services/studyPlanner/planMath.js`, `aiPlanSchema.js`, `prompts.js`, `planState.js`, `generation.service.js`, `studyTasks.service.js`; `services/taskMapper.js`; `validators/studyPlanner.js`; `controllers/studyPlanner.controller.js`; `routes/studyPlanner.routes.js`; `tests/studyPlanner.unit.test.js`, `tests/studyPlanner.integration.test.js`.

**Backend, changed:** `config/env.js` (AI variables), `config/constants.js`, `models/Task.js` (`studyLink` and unique index), `models/Notification.js`, `models/PlatformSetting.js` (`ai`), `services/models.repository.js`, `services/scheduler.service.js` (study reminders; recurring copies drop `studyLink`), `controllers/api.controller.js` (task→session sync, export and account deletion include study data, shared task mapper), `controllers/phase04.controller.js` (bulk sync, duplicate drops `studyLink`, admin deletion), `routes/index.js`, `routes/phase04.routes.js` (admin `ai` settings), `middleware/security.js` (AI limiter), `middleware/errors.js` (AI error mapping), `scripts/create-indexes.js`, `tests/api.test.js`, `package.json` (`@anthropic-ai/sdk` ^1.15.0), `.env.example`.

**Frontend, new:** `features/studyPlanner/` (`StudyPlannerPage.jsx`, `CreateStudyPlanPage.jsx`, `StudyPlanDetailPage.jsx`, `studyPlannerSlice.js`, `studyPlannerApi.js`, `usePlanActions.js`, `planUtils.js`, and `components/` `PlannerBits`, `PlanCard`, `PlanDialogs`, `ScheduleView`, `SessionCard`, `SessionDialog`, `AdjustPlan`, `PlanEditDialog`, `TopicsPanel`); `features/admin/AdminAiPage.jsx`; `tests/studyPlanner.test.js`.

**Frontend, changed:** `app/router.jsx`, `app/store.js`, `components/layout/navigation.js`, `components/layout/NotificationMenu.jsx`, `components/charts/Charts.jsx` (optional series name), `features/admin/AdminPages.jsx`, `features/notifications/notificationsSlice.js`, `features/tasks/tasksSlice.js` (`tasksUpserted`), `features/tasks/pages/TaskDetailsPage.jsx`, `services/syncMiddleware.js` (never sends `studyLink`), `mock/admin.js` (default settings shape).

**Docs and config:** new [STUDY-PLANNER.md](STUDY-PLANNER.md); updated [API-SPECIFICATION.md](API-SPECIFICATION.md) §15–16, [DATABASE-DESIGN.md](DATABASE-DESIGN.md) §4.8–4.13 and §10, [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md) §21, [TENANT-ARCHITECTURE.md](TENANT-ARCHITECTURE.md), [backend/API.md](../backend/API.md), [README.md](../README.md), `render.yaml`.

## Verification

| Check | Result |
|---|---|
| Backend lint | Passed |
| Backend tests with `TEST_MONGODB_URI` (disposable local database, dropped afterwards) | 63 passed in 9 files |
| Backend tests without a test database | 48 passed, 15 integration tests skipped |
| Frontend lint | Passed |
| Frontend tests | 10 passed |
| Frontend production build | Passed |

The MongoDB integration suite drives the real HTTP API with two registered users and a deterministic fake AI provider. It covers: missing-provider message with nothing created; date, capacity and unknown-field validation; generation that respects dates, weekdays and daily budget; usage logging; retry after malformed and rule-breaking output; failed generation with no partial data, then a successful retry; **tenant isolation** (another user gets 404 on plan read, update, delete, regenerate, adjust, session status/edit, topic update and task creation, and cannot attach another tenant's session or topic to their own plan); session completion and derived topic/plan progress; manual topic completion; duplicate-proof task creation (repeated and three concurrent requests); two-way task/session sync including bulk updates; edit tracking and task title/due-date sync; date bounds; regeneration that keeps completed, edited, annotated and linked sessions and tasks; busy-job 409; adjustment preview, apply, re-apply 404 and stale 409; missed-session rescheduling; statistics; deduplicated reminders; plan deletion with kept or deleted tasks; admin AI switch, daily quota and hourly rate limit; non-admin denied `/admin/ai-usage`.

Unit tests cover the scheduling and progress math, AI output validation, prompt fencing, request schemas, guards on the new models, provider status without credentials, and the Claude adapter's request parameters and error mapping.

Additional checks:

- A separate API instance (port 5055, throwaway database, no API key) started normally, reported `configured: false`, returned `503 AI_NOT_CONFIGURED` with a setup message, and included study data in the account export. The database was dropped afterwards.
- The Claude adapter was run through the real SDK against a local mock of the Messages API: it streams `POST /v1/messages` with adaptive thinking, effort, a JSON-schema output format and `fallbacks: "default"`, sends the fallback beta as a header, parses the streamed JSON and token usage, and maps a 529 overload to `AI_UNAVAILABLE`.
- Your running development API on port 5000 reloaded with the new code and stayed healthy. No test data was written to `my_todo_dev`.

**Not verified:**

- **No live Claude API call was made**, because no API key is configured. Output quality and the account's acceptance of the request parameters (in particular the refusal-fallback beta) must be checked once a key is set. If the API rejects the beta, set `AI_REFUSAL_FALLBACK=false`.
- **The new pages were not exercised in a browser.** No browser automation was available. Lint, the production build and the API tests passed, but layout, dark mode and mobile behaviour have not been visually checked.

## Configuration still required

1. Set `ANTHROPIC_API_KEY` in `backend/.env` (or in Render as a secret variable) and restart the API. Optional: `AI_MODEL` (default `claude-opus-5-5`), `AI_EFFORT` (default `medium`), and the other variables in [STUDY-PLANNER.md §1](STUDY-PLANNER.md).
2. Optionally adjust Admin → Settings → AI features (enabled by default; 30 requests per user per 24 hours).
3. On databases where `autoIndex` is off (production), run `npm run db:indexes` to build the new indexes, including the unique index that prevents duplicate study tasks.

## Notes and limits

- AI jobs run inside the API process, like the existing scheduler. Run a single API process. A job interrupted by a restart is marked failed on the next read, and the user can retry.
- On a standalone MongoDB (as in local development), plan writes run without multi-document transactions. Use a replica set or Atlas in production.
- Pre-existing, not changed: `npm run db:indexes` does not build the `Tenant` model's indexes, although TENANT-ARCHITECTURE.md says it does.
- No production deployment was performed. Phase 07 has not been started.
