# My Todo — System Architecture

| Attribute | Value |
|---|---|
| Document | SYSTEM-ARCHITECTURE.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Related | [FRONTEND-ARCHITECTURE.md](FRONTEND-ARCHITECTURE.md), [BACKEND-ARCHITECTURE.md](BACKEND-ARCHITECTURE.md), [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md), [DATABASE-DESIGN.md](DATABASE-DESIGN.md) |

---

## 1. Purpose

This document describes the overall architecture of My Todo:

- the major building blocks and how they communicate,
- how data flows between them,
- how authentication works end to end,
- how the system is deployed and operated.

Each tier is detailed in its own document.

---

## 2. Architectural Style

| Aspect | Choice |
|---|---|
| Overall | Three-tier client–server: **SPA → REST API → document database**. |
| Frontend | Client-rendered React SPA (Vite build, static hosting on Vercel's CDN). |
| Backend | **Modular monolith**. One Express application organised by feature modules, each layered as routes → controllers → services → models. |
| API style | Resource-oriented REST over HTTPS with JSON, versioned under `/api/v1`. |
| Data | MongoDB Atlas replica set accessed via Mongoose ODM. Owner-scoped document model. |
| Auth | Stateless JWT access token plus server-tracked rotating refresh token, both in HTTP-only cookies. |
| Async work | In-process scheduler inside the API service, made safe for multiple instances by idempotent writes. |
| Language | JavaScript only (ES Modules on the backend, JSX on the frontend). |

**Why a modular monolith instead of microservices:** the domain is cohesive (one user's workspace) and the team is small. Launch-scale load (§4 of the NFRs) fits comfortably in one horizontally scalable service. Feature-module boundaries keep a later extraction possible (for example, moving notifications into a worker) without paying distributed-system costs now.

---

## 3. Architecture Principles

1. **Server is the source of truth for security.** The UI hides what users cannot do, but every rule (authentication, roles, ownership, validation, limits) is enforced by the API.
2. **Owner scoping by construction.** Every query on a personal collection includes `owner = authenticated user`. A Mongoose guard plugin rejects queries that omit it.
3. **Validate at the edge.** All input is parsed by Zod before it reaches a controller. Unknown fields are rejected.
4. **Thin controllers, rich services.** Business rules live in services, which can be tested without HTTP.
5. **Derived over stored.** Overdue state, project progress and counters are computed from source data rather than stored, so they cannot drift.
6. **Fail fast, fail safe.** Invalid configuration aborts startup. Unexpected runtime errors return generic messages and are logged with a correlation ID.
7. **Stateless instances.** No session or cache state lives only in memory, so any instance can serve any request.
8. **Same-site by design.** The frontend and API share a registrable domain (or the API is proxied under the frontend origin), so cookies are first-party.

---

## 4. Repository and Package Structure

```text
my-todo/
├── docs/                         Phase 01 documentation (this set)
├── frontend/                     Vite + React SPA (deployed to Vercel)
│   ├── index.html
│   ├── vite.config.js
│   ├── eslint.config.js
│   ├── jsconfig.json             editor path aliases only (not TypeScript)
│   ├── vercel.json               SPA fallback, security headers, optional /api rewrite
│   ├── package.json
│   └── src/                      see FRONTEND-ARCHITECTURE.md §2
└── backend/                      Express API (deployed to Render)
    ├── package.json              "type": "module"
    ├── eslint.config.js
    ├── src/                      see BACKEND-ARCHITECTURE.md §2
    ├── scripts/                  seed-admin.js, migrations
    └── tests/
```

The two packages are versioned together in one repository but built, tested and deployed independently.

---

## 5. Container View

```mermaid
flowchart TB
    subgraph browser["User's Browser"]
        spa["React SPA<br/>Redux Toolkit store<br/>RTK Query cache<br/>Axios client"]
    end

    subgraph vercel["Vercel"]
        cdn["CDN: index.html and hashed JS/CSS assets<br/>security headers, SPA fallback"]
    end

    subgraph render["Render Web Service"]
        direction TB
        mw["Express middleware<br/>helmet, CORS, rate limit, auth, validation"]
        mods["Feature modules<br/>auth, users, tasks, categories, projects,<br/>calendar, notifications, analytics, admin"]
        sched["In-process scheduler<br/>notification triggers every 60 s"]
        mw --> mods
    end

    subgraph atlas["MongoDB Atlas"]
        db[("my_todo database<br/>users, tasks, categories, projects,<br/>notifications, sessions, audit_logs,<br/>platform_settings")]
    end

    mail["Email provider<br/>password reset, security mail"]
    store["Object storage<br/>avatars"]

    spa -->|loads assets| cdn
    spa -->|REST JSON over HTTPS with credentials| mw
    mods -->|Mongoose over TLS| db
    sched -->|batched queries and upserts| db
    mods --> mail
    mods --> store
```

| Container | Responsibility | Technology |
|---|---|---|
| React SPA | Rendering, routing, client state, server-state cache, theming, optimistic UI. | React, Vite, Tailwind CSS, Redux Toolkit, RTK Query, React Router DOM, Axios, Lucide React, Recharts |
| Vercel CDN | Serves immutable build assets. Applies security headers. Rewrites unknown paths to `index.html`. | Vercel static hosting |
| Express API | Authentication, authorization, validation, business logic, persistence, scheduling. | Node.js, Express, Mongoose, Zod, jsonwebtoken, bcrypt |
| MongoDB Atlas | Durable storage, indexes, transactions, TTL expiry. | MongoDB replica set |
| Email provider | Delivers password-reset links and security confirmations. | To be selected (open decision) |
| Object storage | Stores processed avatar images and serves them over HTTPS. | To be selected (open decision) |

---

## 6. Frontend–Backend Communication

### 6.1 Protocol and Format

| Aspect | Rule |
|---|---|
| Transport | HTTPS only in all deployed environments. |
| Base path | `/api/v1` (versioned). Breaking changes go to `/api/v2`, with `v1` kept until clients migrate. |
| Format | `application/json; charset=utf-8` for requests and responses. Avatar upload uses `multipart/form-data`. |
| Credentials | Axios instance with `withCredentials: true`. Auth travels only in cookies, never in `Authorization` headers or `localStorage`. |
| Envelope | Success: `{ "success": true, "data": …, "meta"?: … }`. Error: `{ "success": false, "error": { "code", "message", "details"?, "requestId" } }`. |
| Correlation | The API generates or propagates `X-Request-Id` and returns it on every response. |
| Caching | Authenticated API responses send `Cache-Control: no-store`. Client caching is handled by RTK Query in memory only. |
| Timeouts | Axios timeout of 15 s (60 s for the data export). |

### 6.2 Client Data Layer

- **RTK Query** owns server state (tasks, projects, categories, notifications, analytics, admin data). It uses a custom `axiosBaseQuery`, so every request goes through one Axios instance.
- **Tag-based invalidation** keeps dependent views fresh. For example, a task mutation invalidates `Task` lists, `Analytics`, `Calendar` and the affected `Project`.
- **Axios interceptors** do three jobs:
  - normalise errors,
  - transparently refresh an expired access token once (single-flight, coordinated across tabs),
  - signal session expiry to the auth slice.

### 6.3 Request Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant SPA as React SPA
    participant AX as Axios client
    participant MW as Express middleware
    participant C as Controller
    participant S as Service
    participant DB as MongoDB Atlas
    U->>SPA: Clicks the checkbox on a task
    SPA->>SPA: Optimistic update of the cached task
    SPA->>AX: POST /api/v1/tasks/:taskId/complete
    AX->>MW: HTTPS request with mt_access cookie
    MW->>MW: requestId, helmet, CORS, rate limit, JSON parser
    MW->>MW: verifyOrigin, authenticate, validate params
    MW->>C: req.user and parsed input
    C->>S: complete with userId and taskId
    S->>DB: findOneAndUpdate filtered by _id and owner
    DB-->>S: Updated document or null
    alt Task exists and is owned by the user
        S-->>C: Task DTO
        C-->>AX: 200 success envelope
        AX-->>SPA: Resolve and invalidate dashboard, analytics and calendar tags
    else Missing or owned by someone else
        S-->>C: throws NotFound
        C-->>AX: 404 NOT_FOUND error envelope
        AX-->>SPA: Roll back the optimistic update and show a toast
    end
```

---

## 7. Backend–Database Interaction

| Concern | Design |
|---|---|
| Driver | Mongoose (current stable major) with one connection per process. `maxPoolSize: 20`, `serverSelectionTimeoutMS: 10000`. |
| Database | `my_todo`. Collections: `users`, `tasks`, `categories`, `projects`, `notifications` (core), plus `sessions`, `audit_logs`, `platform_settings` (supporting). See [DATABASE-DESIGN.md](DATABASE-DESIGN.md). |
| Query scoping | Tenant-owned services pass the authenticated `tenantId`. The **ownership-guard plugin** throws if tenant-owned data queries lack tenant context, unless explicitly bypassed for named system or Super Admin aggregate jobs. |

See [Tenant Architecture](TENANT-ARCHITECTURE.md) for the tenant model, Super Admin role, tenant management APIs, and reviewed legacy-data migration procedure.
| Strictness | `strict: true` (unknown fields dropped on write) and `strictQuery: true` (unknown filter paths dropped). The real defence against operator injection is Zod validation upstream. |
| Reads | `.lean()` for read-only list and aggregate paths. Projections exclude internal fields (`passwordHash`, reset tokens, notification state). |
| Writes | Atomic single-document updates (`findOneAndUpdate` with owner filter). Multi-document invariants use **transactions** (`session.withTransaction`): category delete, project delete, account delete, password reset. |
| Aggregations | Analytics and dashboard counters use `$match` on `owner` first (index-backed), then `$facet`, `$group` and `$dateTrunc` with the user's `timezone`. |
| Index management | Indexes are declared in schemas. `autoIndex` is enabled in development and disabled in production, where `syncIndexes()` runs in a deploy-time script. |
| Expiry | TTL indexes remove notifications (90 d), sessions (at expiry) and audit logs (180 d). |

---

## 8. Authentication Architecture (Overview)

Authentication is detailed in [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md). In summary:

1. **Login or registration** verifies credentials with bcrypt, creates a `sessions` document holding a SHA-256 hash of a random refresh token, and sets two HTTP-only cookies:
   - `mt_access`: JWT, 15 min, `Path=/api`.
   - `mt_refresh`: opaque token, 7 or 30 days, `Path=/api/v1/auth`.
2. **Every API request** sends `mt_access` automatically. The `authenticate` middleware:
   - verifies the signature, issuer, audience and expiry,
   - loads the user,
   - rejects the request if the account is suspended or the token's `tv` (token version) is stale.
3. **On expiry**, the API answers `401`. The Axios interceptor calls `POST /auth/refresh` once, which **rotates** the refresh token, and then replays the original request.
4. **Refresh-token reuse** (presenting an already-rotated token outside a 10-second grace window) revokes the whole session as a theft signal.
5. **Logout** revokes the session and clears both cookies. "Logout all", password change, password reset and suspension increment the user's `tokenVersion` and revoke sessions, so every outstanding access token dies on its next use.

```mermaid
sequenceDiagram
    autonumber
    participant SPA as React SPA
    participant API as Express API
    participant DB as MongoDB
    SPA->>API: POST /api/v1/auth/login with email and password
    API->>DB: Find user by email, including passwordHash
    API->>API: bcrypt.compare and status check
    API->>DB: Insert session with refresh token hash
    API-->>SPA: 200 user, Set-Cookie mt_access and mt_refresh
    Note over SPA,API: About 15 minutes later the access token expires
    SPA->>API: GET /api/v1/tasks
    API-->>SPA: 401 TOKEN_EXPIRED
    SPA->>API: POST /api/v1/auth/refresh with mt_refresh cookie
    API->>DB: Find session by token hash, rotate hash
    API-->>SPA: 200, Set-Cookie with new mt_access and mt_refresh
    SPA->>API: Retry GET /api/v1/tasks
    API-->>SPA: 200 task list
```

---

## 9. Deployment Architecture

### 9.1 Production Topology

```mermaid
flowchart LR
    subgraph users["Clients"]
        b["Browsers<br/>desktop and mobile"]
    end
    subgraph vercel["Vercel"]
        fe["app.example-domain<br/>static SPA"]
    end
    subgraph render["Render, same region as Atlas"]
        be["api.example-domain<br/>Web Service, 1 to N instances<br/>health check /api/v1/health"]
    end
    subgraph atlas["MongoDB Atlas, dedicated tier"]
        rs[("3-node replica set<br/>Cloud Backup enabled")]
    end
    b -->|HTTPS| fe
    b -->|HTTPS with first-party cookies| be
    be -->|TLS, IP access list| rs
```

`example-domain` is a placeholder for the production domain, which has not been chosen yet (open decision D-01 in the Phase 01 report).

### 9.2 Why the Topology Must Be Same-Site (ADR-04)

`*.vercel.app` and `*.onrender.com` are both on the Public Suffix List. A SPA on `my-todo.vercel.app` calling `my-todo-api.onrender.com` is therefore **cross-site**. Its cookies would need `SameSite=None` and would count as third-party cookies, which Safari blocks and other browsers increasingly restrict. Authentication would then fail for many users.

Two supported topologies keep cookies first-party:

| Topology | How it works | Use |
|---|---|---|
| **A. Custom domain (recommended for production)** | Frontend at `app.<domain>` (Vercel), API at `api.<domain>` (Render). Same registrable domain means **same-site**: `SameSite=Lax/Strict` cookies are sent on XHR calls. CORS allows the exact app origin with credentials. | Production |
| **B. Vercel rewrite proxy** | `vercel.json` rewrites `/api/:path*` to the Render URL. The browser only talks to the Vercel origin, so cookies are first-party and no CORS is needed. | Preview deployments, or production until a domain exists |

Topology B trade-offs:

- one extra network hop,
- Vercel's proxy timeout applies to API calls,
- the client IP reaches Render through two proxies (affects rate-limit keying; see [SECURITY-ARCHITECTURE.md §12](SECURITY-ARCHITECTURE.md#12-rate-limiting-and-brute-force-protection)).

The frontend reads its API base URL from `VITE_API_BASE_URL` (`https://api.<domain>/api/v1` for A, `/api/v1` for B), so switching topology needs no code change.

### 9.3 Environments

| Environment | Frontend | Backend | Database | Notes |
|---|---|---|---|---|
| Local development | Vite dev server `http://localhost:5173`. Vite proxies `/api` to the backend, so requests are same-origin. | `node --watch` on `http://localhost:5000` | Atlas development cluster (M0) or local MongoDB replica set (transactions need a replica set) | `COOKIE_SECURE=false`. Seeded test data. |
| Preview | Vercel preview deployment per pull request (topology B) | Render staging service | Atlas staging cluster | Separate secrets. No production data. |
| Production | Vercel production (`app.<domain>`) | Render paid instance (`api.<domain>`) | Atlas M10+ in the same cloud region as Render | Backups, monitoring, alerts. |

### 9.4 Build and Release Pipeline (Proposed)

```mermaid
flowchart LR
    dev["Developer pushes branch"] --> ci["CI: lint, unit and integration tests,<br/>TypeScript-file guard, npm audit"]
    ci -->|pull request| prev["Vercel preview and Render staging"]
    prev -->|review and merge to main| main["main branch"]
    main --> vfe["Vercel production build<br/>vite build"]
    main --> rbe["Render production deploy<br/>npm ci, sync indexes, start"]
    rbe --> hc{"Health check passes?"}
    hc -->|yes| live["Traffic switched to new instance"]
    hc -->|no| keep["Old instance keeps serving"]
```

| Platform | Build command | Start / output | Key settings |
|---|---|---|---|
| Vercel | `npm ci && npm run build` (root `frontend/`) | `dist/` | SPA fallback rewrite to `/index.html`. Security headers. Env `VITE_API_BASE_URL`. |
| Render | `npm ci --omit=dev` (root `backend/`) | `node src/server.js` | Health check path `/api/v1/health`. Env vars from the backend env schema. Auto-deploy on `main`. |
| Atlas | — | — | Database user with `readWrite` on `my_todo` only. IP access list = Render outbound IPs (never `0.0.0.0/0` in production). |

---

## 10. Background Processing

The API process hosts a lightweight scheduler (a `setInterval` loop with an overlap guard) that runs every 60 seconds. It creates notifications from the current state of the data, not from events, so missed runs are caught up automatically.

```mermaid
flowchart TD
    tick["Scheduler tick every 60 s"] --> guard{"Previous run still active?"}
    guard -->|yes| skip["Skip this tick"]
    guard -->|no| q1["Find open tasks due within 48 h<br/>not yet processed for due-soon"]
    q1 --> f1["Filter by each owner's preference and lead time"]
    f1 --> w1["Upsert task_due_soon notifications by dedupeKey<br/>mark task notifiedDueSoonAt"]
    w1 --> q2["Find open tasks past due<br/>not yet processed for overdue"]
    q2 --> w2["Upsert task_overdue notifications<br/>mark notifiedOverdueAt"]
    w2 --> q3["Find open tasks with reminderAt reached<br/>not yet processed"]
    q3 --> w3["Upsert task_reminder notifications<br/>mark notifiedReminderAt"]
    w3 --> q4["Find active projects with deadline in lead window"]
    q4 --> w4["Upsert project_due_soon notifications<br/>mark notifiedDeadlineSoonAt"]
    w4 --> done["Log run summary and duration"]
```

Multi-instance safety: the `(owner, dedupeKey)` unique index makes notification creation idempotent, and the `notified*At` flags are set with conditional updates. Two instances running the same tick therefore produce no duplicates. Optionally, `SCHEDULER_ENABLED=false` can disable the scheduler on all but one instance.

---

## 11. Cross-Cutting Concerns

| Concern | Approach |
|---|---|
| **Time zones** | All instants are stored in UTC (`Date`). Each user has an IANA `timezone`. Day/week/month boundaries are computed in that zone: on the server with `@date-fns/tz` and MongoDB `$dateTrunc`/`$dateToString` `timezone` options, and on the client with the same library. Calendar and analytics endpoints accept local dates (`YYYY-MM-DD`) and interpret them in the user's zone. |
| **Logging** | `pino` JSON logs with request ID, user ID, route, status and latency. Redaction of cookies, auth headers, passwords and tokens. |
| **Error handling** | A typed `ApiError` hierarchy and one global error middleware produce the standard envelope (backend). Route-level error boundaries and normalised API errors on the frontend. |
| **Configuration** | Twelve-factor environment variables, validated at startup with Zod. Frontend build-time `VITE_*` variables contain no secrets. |
| **Theming** | Light, dark and system themes via Tailwind's class-based dark variant and CSS variables. The preference is applied before first paint and synced to the account. |
| **Caching** | No server-side cache in v1 except the platform-settings singleton (in-memory, 60 s TTL per instance). Client-side RTK Query cache. |
| **Internationalisation** | English UI strings centralised for later extraction. Dates formatted with `Intl` according to time zone and the 12 h/24 h preference. |

---

## 12. Architecture Decision Records

| ADR | Decision | Rationale | Consequences |
|---|---|---|---|
| ADR-01 | Modular monolith backend. | Cohesive domain, small team, modest scale. | Simple deployment. Feature modules keep future extraction possible. |
| ADR-02 | JavaScript only (no TypeScript). | Project mandate. | Type safety comes from Zod at the boundaries, JSDoc on service signatures, ESLint and tests. |
| ADR-03 | JWT access token and rotating opaque refresh token in HTTP-only cookies. | Keeps tokens away from XSS. Short access lifetime. Server-side revocation via sessions and `tokenVersion`. | Requires CSRF defences (SameSite, Origin check, JSON-only) and a same-site topology. |
| ADR-04 | Same-site deployment topology (custom domain, or Vercel rewrite proxy). | Third-party cookie blocking would break cross-site auth. | Needs a domain for production (open decision). Preview uses the proxy. |
| ADR-05 | RTK Query with an Axios base query for server state. Redux slices only for client state. | Caching, de-duplication, tag invalidation and optimistic updates without hand-written thunks. Satisfies the Redux Toolkit and Axios mandates together. | The team must follow the tag invalidation map in the frontend architecture. |
| ADR-06 | In-process scheduler with idempotent, state-based processing. | No extra infrastructure. Survives restarts and multiple instances. | Notifications depend on the API being awake (paid Render tier). Can later move to a Render Cron Job or worker. |
| ADR-07 | Polling (60 s) for notification counts instead of WebSockets/SSE. | Simple, cache-friendly and robust behind proxies. Meets the 2-minute delivery target. | Slight delay. Upgrade path to SSE documented. |
| ADR-08 | Derived values (overdue, progress, counts) computed at read time. | Avoids drift and denormalisation bugs. | Requires good compound indexes and aggregation pipelines. |
| ADR-09 | Owner-scoped queries enforced by a Mongoose guard plugin plus a cross-tenant test suite. | Defence in depth against developer mistakes. | Admin and system jobs must opt out explicitly, which keeps them easy to audit. |
| ADR-10 | Search by escaped, case-insensitive regex on title and description, scoped by `owner`. | Partial-word matching is expected in a task search box. The per-user dataset is bounded (≤ 10,000 tasks). | Not full-text ranked. Upgrade path: Atlas Search index. |
| ADR-11 | Store instants in UTC plus a per-user IANA time zone. All-day due dates are stored as end of local day with `allDay: true`. | Correct "today" and "overdue" semantics across zones. | If a user changes time zone, all-day tasks keep their absolute instant (documented limitation). |
| ADR-12 | Express 5. | Native async error propagation (no `asyncHandler` wrappers), maintained major line. | Some Express 4-era middleware (e.g. `express-mongo-sanitize`) is incompatible and is not used. Zod validation covers its purpose. |
| ADR-13 | Hard deletes with confirmation (no trash) in v1. | Simplicity. Privacy expectations for account deletion. | No undo for deletions. A trash feature is a later enhancement. |

---

## 13. Architecture Risks

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|:---:|:---:|---|
| AR-01 | Production launched on free tiers (Render spin-down, Atlas M0). | Medium | High | Release checklist requires paid tiers (see NFR §15). |
| AR-02 | No custom domain at launch. | Medium | Medium | Topology B (Vercel rewrite) is fully supported. Monitor proxy latency and timeouts. |
| AR-03 | Scheduler runs on several instances concurrently. | Medium | Low | Idempotent upserts and conditional flag updates. Optional `SCHEDULER_ENABLED`. |
| AR-04 | In-memory rate-limit counters are per instance. | Medium (once scaled) | Medium | Switch to a shared store (MongoDB-backed or Redis) before running more than one instance. |
| AR-05 | Regex search slows for heavy users. | Low | Low | 10,000-task cap, 100-char query limit, owner index prefix. Atlas Search upgrade path. |
| AR-06 | Email or avatar storage provider not selected. | High (today) | Medium | Listed as blocking decisions in the Phase 01 report. Adapter interfaces isolate the choice. |
| AR-07 | Time-zone edge cases (DST, zone changes). | Medium | Low | One tz library on both sides. Tests around DST transitions. ADR-11 documents the limitation. |
