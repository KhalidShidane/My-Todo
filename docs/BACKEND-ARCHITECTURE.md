# My Todo — Backend Architecture

| Attribute | Value |
|---|---|
| Document | BACKEND-ARCHITECTURE.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Stack | Node.js (Active LTS) · Express 5 · JavaScript ES Modules · MongoDB Atlas · Mongoose · JWT · bcrypt · Zod |
| Related | [API-SPECIFICATION.md](API-SPECIFICATION.md), [DATABASE-DESIGN.md](DATABASE-DESIGN.md), [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md) |

---

## 1. Overview

The backend is a single Express 5 application (a **modular monolith**). It exposes the REST API under `/api/v1`, persists data in MongoDB Atlas through Mongoose, and hosts the notification scheduler.

It is written in JavaScript ES Modules (`"type": "module"` in `package.json`). TypeScript is not used anywhere. Types at the boundaries are enforced at runtime by Zod (requests and environment) and Mongoose (persistence). Service functions are documented with JSDoc.

---

## 2. Directory Structure

```text
backend/
├── package.json                  "type": "module", "engines": { "node": ">=<Active LTS>" }
├── eslint.config.js
├── .env.example                  every variable from §12 with safe placeholder values
├── scripts/
│   ├── seed-admin.js             idempotent admin creation/promotion
│   ├── seed-dev.js               demo data (refuses NODE_ENV=production)
│   ├── sync-indexes.js           Model.syncIndexes() for all models
│   └── migrations/               NNN-description.js (idempotent)
├── src/
│   ├── server.js                 process entry: env → DB → app.listen → scheduler → signal handlers
│   ├── app.js                    builds the Express app (middleware pipeline + routers), no listen
│   ├── config/
│   │   ├── env.js                Zod-validated, frozen config object
│   │   ├── db.js                 Mongoose connect with retry/backoff; connection event logging
│   │   ├── cors.js               CORS options from CORS_ORIGINS
│   │   ├── cookies.js            cookie option builders for mt_access / mt_refresh
│   │   ├── rateLimits.js         limiter definitions (§2.13 of the API spec)
│   │   └── constants.js          enums, defaults, limits (mirrors DATABASE-DESIGN)
│   ├── routes/
│   │   ├── index.js              v1 router: mounts module routers
│   │   ├── system.routes.js      /health, /platform/public-settings
│   │   ├── auth.routes.js
│   │   ├── user.routes.js
│   │   ├── task.routes.js
│   │   ├── category.routes.js
│   │   ├── project.routes.js
│   │   ├── calendar.routes.js
│   │   ├── notification.routes.js
│   │   ├── analytics.routes.js
│   │   └── admin.routes.js
│   ├── controllers/              one file per module: *.controller.js
│   ├── services/
│   │   ├── auth.service.js       register, login, logout, logoutAll, refresh, forgot/verify/reset password
│   │   ├── token.service.js      sign/verify JWT, random tokens, SHA-256 hashing
│   │   ├── session.service.js    create, rotate (grace window, reuse detection), revoke, list
│   │   ├── user.service.js       profile, password change, settings, account deletion, export
│   │   ├── avatar.service.js     image validation/processing → storage adapter
│   │   ├── task.service.js       task CRUD, complete/reopen, subtasks, list query builder, tags
│   │   ├── category.service.js
│   │   ├── project.service.js    CRUD, progress aggregation, delete strategies
│   │   ├── calendar.service.js   range items, upcoming agenda
│   │   ├── notification.service.js  list/mark/delete, security notifications
│   │   ├── notificationJobs.service.js  scheduler trigger processing
│   │   ├── analytics.service.js  overview, productivity series, distribution, completion, streaks
│   │   ├── admin.service.js      stats, user list/detail, status changes
│   │   ├── platformSettings.service.js  singleton with 60 s in-memory cache
│   │   ├── audit.service.js      append-only audit writes, admin queries
│   │   ├── email.service.js      provider-agnostic adapter + templates
│   │   └── storage.service.js    provider-agnostic object storage adapter
│   ├── models/
│   │   ├── User.js  Task.js  Category.js  Project.js  Notification.js
│   │   ├── Session.js  AuditLog.js  PlatformSetting.js
│   │   └── plugins/
│   │       ├── ownershipGuard.plugin.js
│   │       └── toJSON.plugin.js  (_id → id, remove __v and hidden fields)
│   ├── validators/
│   │   ├── common.validators.js  objectId, pagination, sort factory, csv enums, localDate, isoDateTime,
│   │   │                         timezone, hexColor, password policy, boolean strings
│   │   └── auth|user|task|category|project|calendar|notification|analytics|admin.validators.js
│   ├── middleware/
│   │   ├── requestId.js  authenticate.js  authorize.js  validate.js  verifyOrigin.js
│   │   ├── maintenanceGate.js  rejectOperatorKeys.js  noStore.js  upload.js
│   │   ├── notFound.js  errorHandler.js
│   ├── jobs/
│   │   └── scheduler.js          interval loop, overlap guard, start/stop
│   └── utils/
│       ├── ApiError.js           error class + factories (badRequest, notFound, …)
│       ├── response.js           sendSuccess, sendCreated, sendPaginated, sendNoContent
│       ├── pagination.js         page/limit → skip/limit, meta builder
│       ├── query.js              sort builder (allowlist, priorityRank, null-last), filter helpers
│       ├── escapeRegex.js
│       ├── dates.js              tz-aware boundaries via @date-fns/tz
│       ├── crypto.js             randomToken(32), sha256(), timing-safe compare
│       ├── maskIp.js
│       ├── transaction.js        withTransaction(fn) helper
│       └── logger.js             pino instance with redaction
└── tests/
    ├── setup/                    MongoMemoryReplSet, app factory, user/session fixtures
    ├── unit/
    ├── integration/              per module + cross-tenant suite + security suite
    └── contract/                 response shape assertions per endpoint
```

File naming: `<module>.<layer>.js` for routes, controllers, services and validators. Models use `PascalCase.js`. All modules use **named exports**.

---

## 3. Layered Architecture

```mermaid
flowchart LR
    client["HTTP client"] --> mw["Middleware<br/>cross-cutting: security, auth, validation"]
    mw --> routes["Routes<br/>URL plus method to handler chain"]
    routes --> ctrl["Controllers<br/>HTTP adapter: read validated input,<br/>call service, shape response"]
    ctrl --> svc["Services<br/>business rules, ownership scoping,<br/>transactions, orchestration"]
    svc --> models["Models<br/>Mongoose schemas, indexes,<br/>hooks, guard plugin"]
    models --> db[("MongoDB Atlas")]
    svc --> adapters["Adapters<br/>email, storage, audit"]
```

| Layer | Responsibilities | Must not |
|---|---|---|
| **Routes** | Declare method + path and the ordered middleware chain (`rateLimiter → authenticate → maintenanceGate → authorize → validate → controller`). | Contain logic. |
| **Controllers** | Read `req.validated` and `req.user`, call one service function, choose the status code, send the envelope, set cookies (auth). | Query the database. Contain business rules. |
| **Services** | Implement every rule in the functional requirements: ownership-scoped queries, reference checks, limits, status transitions, cascades, transactions, audit writes. Return plain objects (DTOs). | Touch `req`/`res`. Read cookies. |
| **Models** | Schema definitions, validation, indexes, derived-field hooks (`priorityRank`, `nameKey`), JSON transform, ownership guard. | Call services. Contain HTTP concerns. |
| **Middleware** | Cross-cutting concerns (§5). | Contain feature logic. |
| **Validators** | Zod schemas for `params`, `query` and `body` per route. | Access the database (uniqueness is checked in services). |
| **Utilities** | Pure helpers. | Hold state. |

These boundaries are enforced by ESLint `no-restricted-imports`. For example, `controllers/**` may not import `models/**`.

---

## 4. Application Bootstrap and Lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant P as server.js
    participant E as config/env.js
    participant D as config/db.js
    participant A as app.js
    participant S as jobs/scheduler.js
    P->>E: Parse process.env with Zod
    alt invalid configuration
        E-->>P: throw with list of problems
        P->>P: log fatal and exit 1
    end
    P->>D: connect with retry, 5 attempts, exponential backoff
    D-->>P: connected
    P->>A: createApp(config)
    A-->>P: express app
    P->>P: app.listen on PORT
    P->>S: start if SCHEDULER_ENABLED
    Note over P: On SIGTERM or SIGINT
    P->>S: stop and wait for the current run
    P->>P: server.close, drain up to 10 s
    P->>D: mongoose.disconnect
    P->>P: exit 0
```

Process-level safety:

- `unhandledRejection` and `uncaughtException` are logged at `fatal`, then trigger the same graceful shutdown with exit code 1. Render restarts the instance.
- `app.set("trust proxy", TRUST_PROXY)` makes `req.ip` the real client IP behind Render's proxy.
- `app.disable("x-powered-by")`.
- `app.js` exports a factory, so tests create isolated app instances without listening on a port.

---

## 5. Middleware Pipeline

### 5.1 Global Order

```mermaid
flowchart TD
    a["1 requestId<br/>propagate or create X-Request-Id"] --> b["2 pino-http request logger<br/>with redaction"]
    b --> c["3 helmet<br/>API profile"]
    c --> d["4 cors<br/>origin allowlist, credentials"]
    d --> e["5 express.json<br/>limit 100kb, strict, application/json only"]
    e --> f["6 cookieParser"]
    f --> g["7 rejectOperatorKeys<br/>body keys starting with $ or containing a dot"]
    g --> h["8 global rate limiter<br/>600 per 15 min per IP, health exempt"]
    h --> i["9 verifyOrigin<br/>unsafe methods only"]
    i --> j["10 noStore<br/>Cache-Control no-store"]
    j --> k["11 /api/v1 router<br/>per-route chains"]
    k --> l["12 notFound<br/>404 ROUTE_NOT_FOUND"]
    l --> m["13 errorHandler<br/>standard error envelope"]
```

Express 5 uses the `simple` query parser by default, so `?status[$ne]=x` arrives as a literal key `"status[$ne]"`, not a nested object. Combined with Zod's strict query schemas, this removes query-string operator injection.

### 5.2 Middleware Catalogue

| Middleware | Applies to | Behaviour |
|---|---|---|
| `requestId` | All | Accepts an incoming UUID `X-Request-Id` or generates `crypto.randomUUID()`. Sets `req.id` and the response header. |
| `helmet` | All | Defaults plus `contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }` (JSON API), `crossOriginResourcePolicy: same-site`. |
| `cors` | All | Origin function checks the exact-match allowlist. `credentials: true`. Methods `GET, POST, PUT, PATCH, DELETE`. Allowed headers `Content-Type, X-Request-Id`. Exposed headers `X-Request-Id, RateLimit, RateLimit-Policy, Retry-After`. `maxAge: 600`. |
| `express.json` | All | 100 KB limit. Rejects non-object top-level JSON (`strict: true`). |
| `rejectOperatorKeys` | Bodies | Recursively rejects keys beginning with `$` or containing `.` → `400 VALIDATION_ERROR` (defence in depth behind Zod). |
| Rate limiters | Global and per-route | `express-rate-limit`, IETF headers, `429 RATE_LIMITED` envelope with `Retry-After`. Memory store for one instance. A shared store is required before scaling out (AR-04). |
| `verifyOrigin` | `POST`/`PUT`/`PATCH`/`DELETE` | Requires `Origin` (or, as a fallback, the `Referer` origin) to be in the allowlist. Otherwise `403 ORIGIN_NOT_ALLOWED`. |
| `noStore` | All `/api/v1` | `Cache-Control: no-store`, `Pragma: no-cache`. |
| `authenticate` | Protected routes | See §5.3. |
| `maintenanceGate` | Protected routes (after `authenticate`) | When maintenance is on and the caller is not an admin → `503 MAINTENANCE_MODE`. |
| `authorize(...roles)` | Admin routes | `req.user.role` must be in `roles`. Otherwise `403 FORBIDDEN`. |
| `validate(schemas)` | Routes with input | Parses `params`, `query` and `body` with Zod (`.strict()` objects). Stores results in `req.validated` (Express 5's `req.query` is read-only). On failure → `400 VALIDATION_ERROR` with `details`. |
| `upload` | `PUT /users/me/avatar` | `multer` memory storage, one file field `avatar`, `fileSize` 2 MB, MIME allowlist. Magic bytes are verified in `avatar.service`. |
| `notFound` | Fallthrough | `404 ROUTE_NOT_FOUND`. |
| `errorHandler` | Terminal | §13. |

### 5.3 `authenticate` Algorithm

1. Read `req.cookies.mt_access`. If it is missing → `401 UNAUTHENTICATED`.
2. Run `jwt.verify` with `algorithms: ["HS256"]`, `issuer`, `audience` and a clock tolerance of 5 s. `TokenExpiredError` → `401 TOKEN_EXPIRED`. Any other error → `401 INVALID_TOKEN`.
3. Load the user by `sub`, projecting `role status tokenVersion timezone settings name email lastActiveAt`, with `lean()`. Not found → `401 INVALID_TOKEN`.
4. If `payload.tv !== user.tokenVersion` → `401 INVALID_TOKEN` (logout-all, password change or reset, suspension).
5. If `user.status === "suspended"` → `403 ACCOUNT_SUSPENDED`.
6. Set `req.user = { id, role, timezone, settings, name, email, sessionId: payload.sid }`.
7. If `lastActiveAt` is older than 5 minutes, fire-and-forget `updateOne` (errors logged, never fail the request).

---

## 6. Routes

| Router | Mount path | Chain highlights |
|---|---|---|
| `system.routes.js` | `/api/v1` | `/health` (no auth, exempt from global limiter), `/platform/public-settings` |
| `auth.routes.js` | `/api/v1/auth` | Per-endpoint limiters. `logout-all` requires `authenticate`. Refresh and logout read the refresh cookie. |
| `user.routes.js` | `/api/v1/users/me` | `authenticate`, `maintenanceGate` for all. Avatar uses `upload`. Export uses its limiter. |
| `task.routes.js` | `/api/v1/tasks` | `authenticate`, `maintenanceGate`. `/tags` is declared before `/:taskId`. Subtask routes nested. |
| `category.routes.js` | `/api/v1/categories` | `authenticate`, `maintenanceGate`. |
| `project.routes.js` | `/api/v1/projects` | `authenticate`, `maintenanceGate`. |
| `calendar.routes.js` | `/api/v1/calendar` | `authenticate`, `maintenanceGate`. |
| `notification.routes.js` | `/api/v1/notifications` | `authenticate`, `maintenanceGate`. `/unread-count` and `/mark-all-read` before `/:notificationId`. |
| `analytics.routes.js` | `/api/v1/analytics` | `authenticate`, `maintenanceGate`. |
| `admin.routes.js` | `/api/v1/admin` | `authenticate`, `authorize("admin")` for the whole router (the maintenance gate passes admins). |

A **route registry test** walks the Express router stack. It asserts that every non-public route includes `authenticate`, every admin route includes `authorize("admin")`, and every route with input includes `validate` (NFR-SEC-05).

---

## 7. Controllers

Example of the controller pattern, described rather than coded:

1. Destructure `req.validated.params / query / body` and `req.user.id`.
2. Call exactly one service function, for example `taskService.updateTask(userId, taskId, changes)`.
3. Respond with a helper from `utils/response.js`: `sendSuccess(res, dto)`, `sendCreated(res, dto, location)`, `sendPaginated(res, items, meta)` or `sendNoContent(res)`.
4. Auth controllers additionally call `token.service` cookie helpers to set or clear cookies.

Express 5 forwards rejected promises from async handlers to the error middleware, so controllers contain no `try/catch` unless they translate a specific error.

---

## 8. Services

### 8.1 Rules for All Services

- The **first parameter of every owned-resource function is `userId`**. Every query includes `owner: userId`. Services never accept an owner from callers' input.
- **Mutations are single atomic operations** where possible (`findOneAndUpdate({ _id, owner }, update, { new: true, runValidators: true })`). A `null` result → `notFound()`.
- **Reference validation** (`categoryId`, `projectId`) uses owner-scoped `exists()` before the write.
- **Limits** are read from `platformSettings.service` (cached) and checked with `countDocuments({ owner })` before creation.
- **Transactions** use `utils/transaction.js` for the multi-document operations listed in [DATABASE-DESIGN.md §6](DATABASE-DESIGN.md#6-referential-integrity-and-cascade-rules). External side effects (email, storage deletion) run after commit.
- **DTO mapping** happens in services (e.g. `toTaskDto(doc, now)` adds `isOverdue` and `subtaskProgress`, and removes internal fields), so controllers never leak internal fields.
- **Time zones:** functions needing day boundaries take `timezone` (from `req.user`) and use `utils/dates.js`.

### 8.2 Notable Service Logic

| Service | Logic |
|---|---|
| `auth.service.login` | A failure-only limiter keyed by SHA-256(email) runs first (5 failures / 15 min → `429 TOO_MANY_ATTEMPTS`, identical for unknown emails). Normalise email → load user with `+passwordHash`. If the user is missing, run `bcrypt.compare` against a constant dummy hash (timing equalisation) and fail. Check `lockUntil`. Compare the password. On failure, increment `failedLoginAttempts` (lock 15 min at 5) and audit `auth.login_failed`. On success, reset counters, check `status` (suspended → 403), check maintenance (non-admin → 503), create the session, set `lastLoginAt`, audit `auth.login`. |
| `session.service.rotate` | Find by `tokenHash = sha256(presented)`. If found and active, generate a new token, set `previousTokenHash = tokenHash`, `tokenHash = new`, `rotatedAt = now`, `lastUsedAt = now` (conditional update on the old hash, to avoid races). If it is not found as current but matches `previousTokenHash`: within 10 s of `rotatedAt` → reissue the current token's access JWT without rotating, letting the browser keep the newest refresh cookie; after 10 s → revoke the session (`reuse_detected`) and audit. Otherwise → `401 REFRESH_TOKEN_INVALID`. |
| `task.service.listTasks` | Build `$match` from owner + view + filters + escaped regex search. Run an aggregation with `$addFields { _dueSort: { $ifNull: ["$dueDate", <max date>] } }` for null-last due sorting and `priorityRank` for priority, `$sort` with `_id` tie-breaker, then `$facet { items: [$skip, $limit, $lookup category/project summaries], total: [$count] }`. |
| `project.service.attachProgress` | For a page of projects, one aggregation: `$match { owner, project: { $in: ids } }` → `$group by project { total, completed }` → merge. |
| `analytics.service.productivity` | `$match { owner, $or: [createdAt in range, completedAt in range] }` → `$facet` of two `$group`s by `$dateTrunc { date, unit, timezone, startOfWeek }` → fill missing buckets in JS. |
| `admin.service.setStatus` | Guards: target exists. Target is not the caller (`CANNOT_MODIFY_SELF`). Target is not an admin (`CANNOT_MODIFY_ADMIN`). Then, in a transaction: update status and suspension, `$inc tokenVersion`, revoke sessions, write audit. |
| `user.service.deleteAccount` | Verify password. Block if the caller is the last active admin (`LAST_ADMIN`). In a transaction: delete owned documents in all collections, then the user. Write audit with the opaque ID. After commit, delete the avatar file. |

---

## 9. Models

| Model | Collection | Plugins and hooks |
|---|---|---|
| `User` | `users` | `toJSON` (removes `passwordHash`, reset fields, `tokenVersion`, lockout fields). Email lowercase. |
| `Task` | `tasks` | `ownershipGuard`, `toJSON`. `pre("validate")` and `pre("findOneAndUpdate")` derive `priorityRank`, enforce `allDay = false` without `dueDate`, and keep `completedAt` in sync with `status`. |
| `Category` | `categories` | `ownershipGuard`, `toJSON`. Hook derives `nameKey`. |
| `Project` | `projects` | `ownershipGuard`, `toJSON`. Hook derives `nameKey` and maintains `completedAt`. |
| `Notification` | `notifications` | `ownershipGuard`, `toJSON`. Default `expiresAt`. |
| `Session` | `sessions` | `ownershipGuard` (field `user`). |
| `AuditLog` | `audit_logs` | Append-only (no update or delete paths in services). |
| `PlatformSetting` | `platform_settings` | Singleton accessor `getGlobal()`. |

Full field and index specifications are in [DATABASE-DESIGN.md §4](DATABASE-DESIGN.md#4-collection-specifications).

---

## 10. Validators

- Each module exports route schemas, for example `updateTaskSchema = { params: z.object({ taskId: objectId }), body: taskPatchBody }`.
- All object schemas are **strict**: unknown keys are a validation error. This blocks mass assignment (`owner`, `role`, `status` on profile, and so on).
- `PATCH` bodies require at least one key (`.refine(o => Object.keys(o).length > 0)`).
- **Shared building blocks** in `common.validators.js`:

| Schema | Rule |
|---|---|
| `objectId` | `/^[a-f\d]{24}$/i` |
| `pagination` | `page` int ≥ 1 default 1, `limit` int 1–100 default 20 (coerced from strings) |
| `sortParam(allowed)` | csv of ≤ 2 fields from the allowlist with an optional `-` |
| `csvEnum(values)` | comma-separated, de-duplicated, each in `values` |
| `localDate` | `YYYY-MM-DD` and a real calendar date |
| `isoDateTime` | ISO 8601 with `Z` or an offset |
| `timezone` | accepted by `Intl.DateTimeFormat(undefined, { timeZone })` |
| `hexColor` | `^#[0-9A-Fa-f]{6}$` → uppercased |
| `password` | 8–72 chars, ≤ 72 UTF-8 bytes, ≥ 1 letter, ≥ 1 digit |
| `booleanString` | `"true"` / `"false"` → boolean |
| `searchQuery` | trimmed string, 1–100 chars |

- Business validations that need the database (uniqueness, ownership of references, limits) are done in services, not in Zod.

---

## 11. Utilities

| Utility | Purpose |
|---|---|
| `ApiError` | `class ApiError extends Error { status, code, details }` plus factories: `badRequest`, `unauthenticated`, `forbidden`, `notFound`, `conflict`, `unprocessable`, `tooManyRequests`, `serviceUnavailable`. |
| `response.js` | Builds the success envelope. Sets `Location` on 201. |
| `pagination.js` | Converts `page`/`limit` to `skip`. Builds `meta` from `totalItems`. |
| `query.js` | Builds `$sort` from validated sort fields (maps `priority` → `priorityRank`, `dueDate` → `_dueSort`). Helpers for csv filters and `none` references. |
| `escapeRegex.js` | Escapes `.*+?^${}()|[]\` for literal regex search. |
| `dates.js` | `startOfLocalDay`, `endOfLocalDay`, `localDateToUtcRange`, `addLocalDays`, `startOfLocalWeek(weekStartsOn)`. All via `@date-fns/tz` `TZDate`. |
| `crypto.js` | `randomToken(bytes=32)` → base64url. `sha256Hex()`. `timingSafeEqualHex()`. |
| `maskIp.js` | IPv4 → last octet `xxx`. IPv6 → keep the first 3 hextets. |
| `transaction.js` | `withTransaction(async (session) => …)` using `mongoose.startSession()` + `withTransaction`. |
| `logger.js` | pino instance (§15). |

---

## 12. Configuration

All configuration comes from environment variables, validated by Zod in `config/env.js` at startup. Startup fails if any required variable is missing or invalid. The exported object is frozen.

| Variable | Required | Default | Validation / purpose |
|---|:---:|---|---|
| `NODE_ENV` | — | `development` | `development` \| `test` \| `production` |
| `PORT` | — | `5000` | Render injects `PORT`. |
| `MONGODB_URI` | ✔ | — | `mongodb://` or `mongodb+srv://` URI. The database name is `my_todo`. |
| `JWT_ACCESS_SECRET` | ✔ | — | ≥ 43 chars (≥ 256-bit random, base64url). |
| `JWT_ACCESS_SECRET_PREVIOUS` | — | — | Optional, same format. Accepted for verification only during secret rotation ([SECURITY-ARCHITECTURE.md §4](SECURITY-ARCHITECTURE.md#4-jwt-authentication)). |
| `JWT_ISSUER` | — | `my-todo-api` | JWT `iss`. |
| `JWT_AUDIENCE` | — | `my-todo-web` | JWT `aud`. |
| `ACCESS_TOKEN_TTL_SECONDS` | — | `900` | 300–3600. |
| `REFRESH_TOKEN_TTL_DAYS` | — | `7` | 1–30. Session lifetime without Remember me. |
| `REFRESH_TOKEN_REMEMBER_TTL_DAYS` | — | `30` | 7–90. |
| `REFRESH_REUSE_GRACE_SECONDS` | — | `10` | 0–60. |
| `BCRYPT_COST` | — | `12` | 10–14. |
| `CLIENT_URL` | ✔ | — | Absolute URL of the SPA (used in reset links). |
| `CORS_ORIGINS` | ✔ | — | Comma-separated exact origins (scheme + host + port). `*` is forbidden. |
| `COOKIE_SECURE` | — | `true` | Must be `true` when `NODE_ENV=production` (enforced by the schema). |
| `TRUST_PROXY` | — | `1` | Number of trusted proxy hops. |
| `PASSWORD_RESET_TTL_MINUTES` | — | `30` | 10–120. |
| `SCHEDULER_ENABLED` | — | `true` | Disable on extra instances if desired. |
| `SCHEDULER_INTERVAL_SECONDS` | — | `60` | 30–600. |
| `LOG_LEVEL` | — | `info` | pino levels. |
| `EMAIL_FROM` | ✔ in production | — | Sender address. |
| `EMAIL_PROVIDER` and provider credentials (e.g. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`) | ✔ in production | — | Depends on provider decision D-02. In development, a console transport logs a redacted link notice. |
| `STORAGE_PROVIDER` and provider credentials | ✔ when avatars are enabled | — | Depends on provider decision D-03. |
| `APP_VERSION` | — | from package.json | Reported by `/health`. |
| `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME`, `SEED_SUPER_ADMIN_PASSWORD` | Seed script only | — | Never read by the running server. |

`.env` files are git-ignored. `.env.example` documents every variable with placeholders. Locally, Node's `--env-file-if-exists=.env` flag loads it (no `dotenv` dependency). On Render, variables are set in the dashboard or an environment group.

---

## 13. Error Handling

### 13.1 Flow

```mermaid
flowchart TD
    thrown["Error thrown or promise rejected<br/>in middleware, controller or service"] --> eh["errorHandler"]
    eh --> known{"ApiError?"}
    known -->|yes| send1["Use its status, code, message, details"]
    known -->|no| map{"Known library error?"}
    map -->|"Zod, JSON parse, Mongo 11000, Multer, Cast"| send2["Map to a standard code, see table"]
    map -->|"OwnershipGuardError"| bug["Log at error with alert tag<br/>respond 500 INTERNAL_ERROR"]
    map -->|"unknown"| unk["Log at error with stack and requestId<br/>respond 500 INTERNAL_ERROR"]
    send1 --> log4{"status 500 or more?"}
    send2 --> log4
    log4 -->|yes| logerr["log error"]
    log4 -->|no| logwarn["log at warn or info"]
    logerr --> out["Send error envelope with requestId"]
    logwarn --> out
    bug --> out
    unk --> out
```

### 13.2 Mapping Table

| Source | HTTP | `code` |
|---|---|---|
| `ApiError` | its own | its own |
| `ZodError` (from `validate`) | 400 | `VALIDATION_ERROR` (+ `details`) |
| `express.json` parse failure (`entity.parse.failed`) | 400 | `VALIDATION_ERROR` ("Malformed JSON body") |
| `entity.too.large` | 413 | `PAYLOAD_TOO_LARGE` |
| Mongoose `CastError` | 400 | `VALIDATION_ERROR` |
| Mongoose `ValidationError` | 400 | `VALIDATION_ERROR` (+ `details`) |
| Mongo duplicate key `11000` on `users.email` | 409 | `EMAIL_TAKEN` |
| Mongo duplicate key `11000` on `nameKey` | 409 | `DUPLICATE_NAME` |
| `MulterError` `LIMIT_FILE_SIZE` | 413 | `PAYLOAD_TOO_LARGE` |
| Multer or file-type rejection | 415 | `UNSUPPORTED_MEDIA_TYPE` |
| `OwnershipGuardError` | 500 | `INTERNAL_ERROR` (alert-level log) |
| `MongoServerSelectionError` / not connected | 503 | `SERVICE_UNAVAILABLE` |
| Anything else | 500 | `INTERNAL_ERROR` |

Production responses never include stack traces, Mongo error messages or query details. In development, `errorHandler` adds a `debug` field with the stack.

---

## 14. Background Jobs (Scheduler)

### 14.1 Design

- `jobs/scheduler.js` runs `notificationJobs.service.runAll(now)` every `SCHEDULER_INTERVAL_SECONDS` (60 s).
- An **overlap guard** (`isRunning` flag) skips a tick if the previous run is still executing.
- Each trigger type is processed in **batches of 500** with a cursor. Owners' preferences and time zones are loaded per batch with one `$in` query on `users`, skipping suspended users.
- Queries are **state-based**: they look for items whose trigger time is `≤ now` (or within the lead window) and whose `notificationState.*` flag is `null`. A missed run is therefore caught up on the next one (NFR-REL-05).
- Cross-user queries use the explicit ownership-guard bypass `bypass:scheduler`.

### 14.2 Triggers

| Trigger | Query (simplified) | Action |
|---|---|---|
| Task due soon | `status ∈ {todo, in_progress}`, `dueDate ∈ (now, now + 48 h]`, `notificationState.notifiedDueSoonAt = null` | For each task where `dueDate ≤ now + owner.leadHours`: if `settings.notifications.dueSoon`, upsert a `task_due_soon` notification. Then set `notifiedDueSoonAt = now` (conditional on it still being `null` and `dueDate` unchanged). Tasks outside the owner's lead window are left for later ticks. |
| Task overdue | open, `dueDate ≤ now`, `notifiedOverdueAt = null` | Upsert `task_overdue` if enabled. Set the flag. |
| Task reminder | open, `reminderAt ≤ now`, `notifiedReminderAt = null` | Upsert `task_reminder` if enabled. Set the flag. |
| Project deadline soon | `status ∈ {planning, active, on_hold}`, `deadline ∈ (now, now + 48 h]`, `notifiedDeadlineSoonAt = null` | Same lead-time logic. Upsert `project_due_soon` if `projectDeadlines` is enabled. Set the flag. |

Flags are set even when the owner has disabled that type ("processed"), so disabled items are not re-scanned on every tick.

### 14.3 Idempotency and Multiple Instances

- Notifications are written with `updateOne({ owner, dedupeKey }, { $setOnInsert: {...} }, { upsert: true })` against the unique `(owner, dedupeKey)` index, so concurrent runs cannot create duplicates.
- `dedupeKey = "<type>:<resourceId>:<triggerEpochMs>"`. The trigger epoch is the `dueDate`, `reminderAt` or `deadline` value, so a **changed** date creates a fresh key, and the flag reset re-arms it.
- When running more than one instance, `SCHEDULER_ENABLED=false` may be set on all but one to save work. Correctness does not depend on it.
- Future option: move the job to a Render Cron Job or a background worker without changing the service code.

### 14.4 Observability

Each run logs `{ job: "notifications", durationMs, processed: { dueSoon, overdue, reminders, projects }, created }`. A run longer than 30 s logs a warning (NFR-SCAL-06).

---

## 15. Logging

| Aspect | Rule |
|---|---|
| Library | `pino` (JSON) + `pino-http`. Pretty printing only in development. |
| Fields | `time`, `level`, `msg`, `reqId`, `userId` (when authenticated), `method`, `route` (pattern, not raw URL), `statusCode`, `responseTimeMs`. |
| Redaction | `req.headers.cookie`, `req.headers.authorization`, `res.headers["set-cookie"]`, `*.password`, `*.currentPassword`, `*.newPassword`, `*.token`, `*.passwordHash`, `*.email` (in request bodies). Censor string `[REDACTED]`. |
| Levels | `fatal` process failures · `error` 5xx and guard violations · `warn` 4xx security-relevant (401 bursts, 403 origin, 429) · `info` request completion and job summaries · `debug` development detail. |
| Query strings | Not logged for `/auth/*` routes. Tokens are never placed in query strings anyway, except the reset link, which goes to the SPA, not the API. |

---

## 16. External Adapters

| Adapter | Interface | Notes |
|---|---|---|
| `email.service` | `sendPasswordReset({ to, name, resetUrl })`, `sendPasswordChanged({ to, name })` | Plain-text and simple HTML templates. Provider chosen via `EMAIL_PROVIDER` (open decision D-02). Development transport logs a redacted notice. Failures are logged and never change the API response of `forgot-password` (anti-enumeration). |
| `storage.service` | `putAvatar(userId, buffer, contentType) → { url, storageKey }`, `deleteObject(storageKey)` | Provider chosen via `STORAGE_PROVIDER` (open decision D-03). Image processing (square crop to 256 px, re-encode to WebP, strip metadata) happens before upload, either through an image library or the provider's transformation API, depending on the decision. |
| `audit.service` | `record({ action, actorId, targetUserId, req, metadata })` | Never throws into the caller. Failures are logged at `error`. |

---

## 17. Testing Strategy

| Suite | Tools | Content |
|---|---|---|
| Unit | Vitest | Validators, `dates.js` (DST boundaries), `query.js`, `escapeRegex`, DTO mappers, streak calculation, token hashing. |
| Integration | Vitest + Supertest + `mongodb-memory-server` (`MongoMemoryReplSet` for transactions) | Every endpoint: happy path, validation, errors, status codes, envelopes. |
| Cross-tenant | Same | User B against user A's resources for every owned endpoint (see [DATABASE-DESIGN.md §5.3](DATABASE-DESIGN.md#53-verification)). |
| Security | Same | Cookie flags. JWT tampering (alg `none`, wrong secret, wrong `aud`). Stale `tokenVersion`. Refresh reuse. Lockout. Rate limits. Origin check. Operator-key rejection. Suspended-user access. |
| Scheduler | Same + fake timers | Trigger creation, preferences, idempotency under concurrent runs, catch-up after a pause, flag reset on due-date change. |
| Contract | Same | Response shapes match [API-SPECIFICATION.md §3](API-SPECIFICATION.md#3-resource-representations). No internal fields leak. |
| Route registry | Vitest | Every protected route has `authenticate`, admin routes have `authorize`, and input routes have `validate`. |

Coverage targets are in NFR-MAINT-05.

---

## 18. Coding Conventions

- ES Modules only (`import`/`export`), with relative imports including the `.js` extension.
- `async`/`await` everywhere. No callback APIs.
- Named exports. No default exports, except where a tool requires one (e.g. `eslint.config.js`).
- No `console.*` in `src/` (lint rule). Use `logger`.
- Throw `ApiError` factories for expected failures. Never `res.status(...)` from services.
- JSDoc on every exported service function (`@param`, `@returns`, `@throws`).
- Constants and enums live in `config/constants.js`. No magic strings for statuses, priorities or error codes.
- Prettier formatting. ESLint flat config with `eslint:recommended`, the `n` (Node) plugin, `import` rules and boundary restrictions.

---

## 19. npm Scripts (Planned)

| Script | Command | Purpose |
|---|---|---|
| `dev` | `node --watch --env-file-if-exists=.env src/server.js` | Local development with reload. |
| `start` | `node src/server.js` | Production (Render). |
| `lint` | `eslint .` | Lint. |
| `test` | `vitest run` | All test suites. |
| `test:watch` | `vitest` | Watch mode. |
| `seed:admin` | `node --env-file-if-exists=.env scripts/seed-admin.js` | Create or promote the first admin. |
| `seed:dev` | `node --env-file-if-exists=.env scripts/seed-dev.js` | Demo data (non-production only). |
| `db:sync-indexes` | `node scripts/sync-indexes.js` | Apply schema indexes (deploy step). |
| `migrate` | `node scripts/migrations/run.js` | Run pending migrations. |
