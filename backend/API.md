# My Todo API — Phase 04

Base URL: `http://localhost:5000/api/v1`. Successful responses use `{ "success": true, "data": ... }`; paginated lists also include `meta`. Errors use `{ "success": false, "error": { "code", "message", "requestId", "details?" } }`. Authentication uses HTTP-only `mt_access` and `mt_refresh` cookies; browser clients send credentials. Mutating browser requests must include an allowed Origin.

## System and authentication

| Method | Path | Body / query | Access |
|---|---|---|---|
| GET | `/health` | — | Public; reports database readiness |
| POST | `/auth/register` | `{name,email,password,confirmPassword?,timezone?}` | Public, rate limited; creates a user, personal tenant and session transactionally |
| GET/PATCH | `/workspace` | Workspace metadata; PATCH accepts name/preferences only | Authenticated, resolved from tenant membership |
| POST | `/auth/login` | `{email,password,rememberMe?}` | Public, rate limited |
| POST | `/auth/logout` | — | Public; revokes refresh session when present and clears cookies |
| POST | `/auth/refresh` | — | Refresh cookie; rotates the opaque refresh token |
| POST | `/auth/forgot-password` | `{email}` | Public, rate limited; generic accepted response |
| POST | `/auth/reset-password` | `{token,password,confirmPassword?}` | Public, rate limited |
| GET | `/users/me` | — | Authenticated |
| PATCH | `/users/me` | `{name?,jobTitle?,bio?,timezone?}` | Authenticated |
| PATCH | `/users/me/password` | `{currentPassword,newPassword,confirmPassword?}` | Authenticated, rate limited; revokes sessions |
| PATCH | `/users/me/settings` | Partial theme/accent/calendar/notification settings | Authenticated |
| POST | `/auth/logout-all` | — | Authenticated; revokes all sessions |
| GET | `/users/me/sessions` | — | Authenticated; returns active sessions with masked IPs |
| DELETE | `/users/me/sessions/:sessionId` | — | Authenticated; revokes an owned session |
| GET | `/users/me/export` | — | Authenticated, rate limited; exports owned data |
| DELETE | `/users/me` | `{password,confirmation:"DELETE"}` | Authenticated, rate limited; transactionally removes account and workspace |

## Tasks

| Method | Path | Body / query | Access |
|---|---|---|---|
| GET | `/tasks` | `page,limit,q,view,status,priority,projectId,due,dueFrom,dueTo,sort` | Own records only; paginated |
| POST | `/tasks` | title, description, dates, status, priority, `projectId`, tags, subtasks | Authenticated; owned references only |
| GET | `/tasks/:taskId` | — | Authenticated; foreign IDs return 404 |
| PATCH | `/tasks/:taskId` | Partial task fields | Authenticated; owned record only |
| PATCH | `/tasks/:taskId/status` | `{status}` | Authenticated; owned record only |
| DELETE | `/tasks/:taskId` | — | Authenticated; owned record only; 204 |

## Projects, analytics and calendar

| Method | Path | Body / query | Access |
|---|---|---|---|
| GET/POST | `/projects` | `GET`: page, limit, q, status; `POST`: name, description, color, status, dates | Authenticated, tenant-scoped |
| GET/PATCH/DELETE | `/projects/:projectId` | Partial project on PATCH; DELETE accepts `taskStrategy=unassign\|delete` | Authenticated, tenant-scoped; progress included |
| GET | `/analytics/overview` | — | Authenticated; real task counters |
| GET | `/analytics/distribution` | `scope=all\|open` | Authenticated; status, priority and project counts |
| GET | `/analytics/productivity` | `granularity=day\|week\|month`, `from`, `to` | Authenticated; created/completed series |
| GET | `/calendar` | required `from,to`; `include,dateField,showCompleted,projectId,priority` | Authenticated; maximum 42 days, local user dates |
| GET | `/calendar/upcoming` | `days` (1–30), `limit` (1–100) | Authenticated |

## Budget

| Method | Path | Body / query | Access |
|---|---|---|---|
| GET | `/budget` | — | Authenticated; returns the workspace income, currency, and spending allocations (or an empty budget) |
| PUT | `/budget` | `{income,currency,allocations:[{name,amount}]}` | Authenticated; saves one budget per workspace; currencies: `USD`, `SOS`, `KES` |

Input is validated with strict Zod schemas. Typical statuses are 400 validation error, 401 unauthenticated, 403 forbidden/origin rejected, 404 missing or foreign-owned resource, 409 duplicate email/name, 429 rate limited, and 503 database unavailable. Password hashes and reset token hashes are excluded from user responses. Search strings are escaped before regex use.

## Local setup

1. Install Node.js 22.9+ and MongoDB, or create an Atlas database.
2. From `backend/`, run `npm install` and `npm run setup:env`. This creates an ignored `.env` with a generated development JWT secret; edit `MONGODB_URI` if you use Atlas.
3. If a MongoDB Windows service is already running on the default port, set `MONGODB_URI=mongodb://127.0.0.1:27017/my_todo_dev` in `.env`. Otherwise, run `npm run db:dev` for a local replica set on port 27018 (requires `mongod` on PATH or `MONGOD_PATH`).
4. In another terminal, run `npm run dev` from `backend/`; then run `npm install` and `npm run dev` from `frontend/`.
5. Open `http://localhost:5173` and register. Forgot-password delivery defaults to a development log link; configure SMTP for actual delivery.

For existing data, set `SUPER_ADMIN_EMAIL` to the existing account that should be the only Super Admin and run `npm run db:migrate-tenants` for a read-only dry run. Review it and take a verified backup before running `npm run db:migrate-tenants -- --apply`, then run `npm run db:indexes`. For a new install, set `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME` and a strong `SEED_SUPER_ADMIN_PASSWORD`, then run `npm run seed:admin`. See [Tenant Architecture](../docs/TENANT-ARCHITECTURE.md).

## AI Study Planner (Phase 06)

Routes, request bodies and errors: [API specification §16](../docs/API-SPECIFICATION.md). Configuration, behaviour and troubleshooting: [STUDY-PLANNER.md](../docs/STUDY-PLANNER.md).

| Method | Path | Access |
|---|---|---|
| GET | `/study-plans/ai-status`, `/study-plans/stats`, `/study-plans` | Authenticated; tenant-scoped |
| POST | `/study-plans` | Authenticated; AI rate limited; 202 and background generation |
| GET/PATCH/DELETE | `/study-plans/:planId` | Authenticated; tenant-scoped; delete takes `taskStrategy=keep` or `delete` |
| POST | `/study-plans/:planId/regenerate`, `/study-plans/:planId/adjust` | Authenticated; AI rate limited |
| POST/DELETE | `/study-plans/:planId/adjust/apply`, `/study-plans/:planId/adjust` | Authenticated; apply or discard a preview |
| POST/PATCH/DELETE | `/study-plans/:planId/topics[/:topicId]` | Authenticated |
| POST/PATCH/DELETE | `/study-plans/:planId/sessions[/:sessionId]`, `.../status`, `.../reschedule`, `/sessions/reorder`, `/sessions/reschedule-missed` | Authenticated |
| POST | `/study-plans/:planId/tasks`, `/study-plans/:planId/sessions/:sessionId/task` | Authenticated; duplicate-safe |
| GET | `/admin/ai-usage` | Super Admin only; aggregates |

### AI environment variables

| Variable | Default | Notes |
|---|---|---|
| `AI_PROVIDER` | unset → `gemini` outside production, `anthropic` in production | `gemini`, `anthropic`, or `none` (disables AI) |
| `GEMINI_API_KEY` | unset | Secret (Google AI Studio). Without the selected provider's key the API starts normally and AI endpoints return `503 AI_NOT_CONFIGURED`. |
| `GEMINI_MODEL` | `gemini-3.6-flash` | Main Gemini model |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.5-flash-lite` | Comma-separated fallback models (max 3) |
| `GEMINI_TIMEOUT_MS` | `150000` | Deadline per Gemini model attempt (10,000–300,000) |
| `GEMINI_THINKING_LEVEL` | `medium` | `low`, `medium`, `high` |
| `ANTHROPIC_API_KEY` | unset | Secret (Anthropic Console) |
| `AI_MODEL` | `claude-opus-5-5` | Claude model ID |
| `AI_EFFORT` | `medium` | Claude only: `low` to `max` |
| `AI_MAX_OUTPUT_TOKENS` | `48000` | 4,000–128,000 (Gemini capped at 65,536) |
| `AI_TIMEOUT_MS` | `300000` | Claude request timeout (10,000–900,000) |
| `AI_REFUSAL_FALLBACK` | `true` | Claude only: server-side refusal fallback beta |
| `AI_RATE_LIMIT_PER_HOUR` | `20` | Per user, AI endpoints |

### Database integration tests

`npm test` skips the study planner integration suite unless `TEST_MONGODB_URI` points at a disposable database. The suite drops that database when it finishes, so never point it at real data:

```powershell
$env:TEST_MONGODB_URI = "mongodb://127.0.0.1:27017/my_todo_phase06_test"; npm test
```

## Phase 04 scope notes

Implemented: task notes, checklists, recurrence, dependencies, task activity, duplication and bulk actions; saved views; persisted notifications and scheduler; date-filtered analytics; database-backed admin overview, user management, audit and system settings; persistent personal preferences. Uploaded attachments, email/SMS and avatar storage are outside the configured project scope. Local MongoDB uses `mongodb://127.0.0.1:27017/my_todo_dev`; the optional replica-set script uses port 27018. No deployment is performed.

## Phase 04 routes

| Method | Path | Body/query | Access |
|---|---|---|---|
| POST | `/tasks/:taskId/duplicate` | â€” | Authenticated; duplicates an owned task |
| POST | `/tasks/bulk` | `{taskIds,action,value?}`; delete/status/priority/project | Authenticated; maximum 100 owned tasks |
| GET | `/tasks/:taskId/activity` | `page,limit` | Authenticated; owned task history |
| GET | `/tasks/:taskId/dependencies` | â€” | Authenticated; owned dependency list and status |
| GET/POST | `/saved-views` | Create with `{name,filters}` | Authenticated; tenant-scoped |
| PATCH/DELETE | `/saved-views/:viewId` | Change name/filters or delete | Authenticated; tenant-scoped |
| GET | `/notifications` | `page,limit,unread` | Authenticated; tenant-scoped |
| PATCH | `/notifications/:notificationId/read` | `{isRead?}` | Authenticated; tenant-scoped |
| PATCH | `/notifications/read-all` | â€” | Authenticated; owner-scoped |
| DELETE | `/notifications/:notificationId` | â€” | Authenticated; owner-scoped |
| DELETE | `/notifications/clear` | `readOnly` | Authenticated; owner-scoped |
| GET | `/system/announcement` | â€” | Authenticated |
| GET | `/admin/overview` | â€” | Super Admin only; system totals and user/tenant/task trends |
| GET | `/admin/users` | `page,limit,q,status,role` | Super Admin only; account data and aggregate counts |
| GET | `/admin/users/:userId/activity` | `page,limit` | Super Admin only; audit events |
| PATCH | `/admin/users/:userId/status` | `{status,reason?}` | Super Admin only; suspension requires a reason; cannot affect Super Admin |
| DELETE | `/admin/users/:userId` | — | Super Admin only; transactionally removes a non-admin account and its workspace |
| GET | `/admin/tenants` | `page,limit,q,status` | Super Admin only; tenant metadata and usage counts |
| GET | `/admin/tenants/:tenantId` | — | Super Admin only; owner details and aggregate counts |
| PATCH | `/admin/tenants/:tenantId/status` | `{status}` | Super Admin only; audited; Super Admin workspace is protected |
| GET | `/admin/activity` | `page,limit,q,action,from,to` | Super Admin only; masked IPs |
| GET/PATCH | `/admin/settings` | Registration, maintenance, announcement, and limits | Super Admin only; audited and enforced by API |

The scheduler runs once per minute in the API process. It uses unique occurrence and notification keys to avoid repeat generation. Attachments are not available because no file-storage provider is configured.
