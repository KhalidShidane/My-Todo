# My Todo — REST API Specification

| Attribute | Value |
|---|---|
| Document | API-SPECIFICATION.md |
| Version | 1.0 (Phase 01 baseline) — API version `v1` |
| Date | 2026-11-26 |
| Base path | `/api/v1` |
| Related | [DATABASE-DESIGN.md](DATABASE-DESIGN.md), [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md), [BACKEND-ARCHITECTURE.md](BACKEND-ARCHITECTURE.md) |

---

## 1. Overview

The My Todo API is a JSON REST API consumed by the My Todo SPA. All paths in this document are relative to the base path `/api/v1`. For example, `POST /tasks` means `POST https://api.<domain>/api/v1/tasks`, or `/api/v1/tasks` behind the Vercel rewrite.

Modules: **System**, **Auth**, **Users**, **Tasks**, **Categories**, **Projects**, **Calendar**, **Notifications**, **Analytics**, **Admin** — 62 endpoints in total (§4).

---

## 2. Conventions

### 2.1 Versioning

- The major version is in the path (`/api/v1`).
- Additive changes (new optional fields, new endpoints) do not change the version.
- Breaking changes (removing or renaming fields, changing semantics) require `/api/v2`.

### 2.2 Authentication

| Item | Specification |
|---|---|
| Mechanism | Cookies only. The browser sends them automatically (`withCredentials: true`). No `Authorization` header is used by the SPA. |
| `mt_access` | JWT access token. `HttpOnly; Secure; SameSite=Lax; Path=/api; Max-Age=900`. |
| `mt_refresh` | Opaque refresh token. `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`. With Remember me: `Max-Age=2592000` (30 days, persistent). Without Remember me (and after registration): no `Max-Age`, so it is a browser-session cookie, and the server-side session expires after 7 days at most. See [SECURITY-ARCHITECTURE.md §5](SECURITY-ARCHITECTURE.md#5-cookie-strategy). |
| "Auth required" | A valid, unexpired `mt_access` whose user is `active` and whose `tv` claim matches the user's `tokenVersion`. |
| Roles | `user`, `super_admin`. Platform routes require the single seeded Super Admin. |
| Tenant boundary | Tenant-owned resources use `tenantId` from the authenticated database user, never from request input. Foreign-tenant IDs return `404 NOT_FOUND`. See [implemented API routes](../backend/API.md) for the current route contract. |

### 2.3 Request Headers

| Header | When | Rule |
|---|---|---|
| `Content-Type: application/json` | Requests with a body | Required. Any other type returns `415 UNSUPPORTED_MEDIA_TYPE`, except the avatar upload (`multipart/form-data`). |
| `Origin` | All unsafe methods (`POST`, `PUT`, `PATCH`, `DELETE`) | Must match the allowlist (`CORS_ORIGINS`). Otherwise `403 ORIGIN_NOT_ALLOWED`. Browsers send it automatically. |
| `X-Request-Id` | Optional | If present and a valid UUID, it is propagated. Otherwise the server generates one. Always echoed in the response. |

JSON request bodies are limited to **100 KB** (`413 PAYLOAD_TOO_LARGE`).

### 2.4 Response Envelope

**Success**

```json
{
  "success": true,
  "data": { "id": "6650a1f2c3d4e5f6a7b8c9d0", "title": "Prepare sprint review" },
  "meta": { "page": 1, "limit": 20, "totalItems": 57, "totalPages": 3, "hasNextPage": true, "hasPrevPage": false }
}
```

- `data` is an object for single resources and an array for collections.
- `meta` appears only on paginated collections.
- `204 No Content` responses have no body.

**Error**

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields.",
    "details": [
      { "field": "title", "message": "Title is required." },
      { "field": "dueDate", "message": "Must be an ISO 8601 date-time." }
    ],
    "requestId": "2f1c9a7e-5b0e-4c8e-9d43-7f0f6f7b5d11"
  }
}
```

`details` is present for validation errors only. `field` uses dot notation for nested paths (`notifications.dueSoonLeadHours`, `subtasks.2.title`).

### 2.5 Identifiers, Dates and Field Naming

| Item | Rule |
|---|---|
| IDs | 24-character hex `ObjectId` strings, exposed as `id`. Invalid IDs in the path return `400 VALIDATION_ERROR` (never a database error). |
| Instants | ISO 8601 UTC with milliseconds in responses (`2026-12-01T20:59:59.999Z`). Requests accept ISO 8601 with `Z` or an explicit offset. |
| Local dates | `YYYY-MM-DD` for calendar ranges, analytics ranges and date filters. They are interpreted in the **user's profile time zone**: a `…From` value means 00:00:00.000 local, and a `…To` value means 23:59:59.999 local (inclusive). |
| Case | `camelCase` keys. Enum values are lowercase `snake_case`. |
| References in requests | `categoryId`, `projectId` (string or `null`). Responses embed summaries: `category: { id, name, color }`, `project: { id, name, color }`. |
| Nulls | Optional unset values are returned as `null` (never omitted) for predictable clients. |

### 2.6 Pagination

| Param | Type | Default | Rules |
|---|---|---|---|
| `page` | integer | `1` | ≥ 1 |
| `limit` | integer | `20` | 1–100 |

Response `meta`: `page`, `limit`, `totalItems`, `totalPages`, `hasNextPage`, `hasPrevPage`. A `page` beyond `totalPages` returns an empty `data` array with correct `meta`.

**Exception:** `GET /categories` is not paginated, because a user can have at most 100 categories.

### 2.7 Filtering

- Filters are query parameters named after the field (`status`, `priority`, `categoryId`, …).
- **Multiple values** for one filter are comma-separated (`status=todo,in_progress`) and combine with **OR**.
- **Different filters** combine with **AND**.
- The special value `none` on reference filters (`categoryId=none`, `projectId=none`) matches resources without that reference.
- Booleans are `true` / `false`.
- Unknown query parameters are rejected with `400 VALIDATION_ERROR`, which catches typos.

### 2.8 Sorting

- `sort` takes a comma-separated list of up to 2 fields. A leading `-` means descending (`sort=-priority,dueDate`).
- Only allowlisted fields per endpoint are accepted. Others return `400 VALIDATION_ERROR`.
- `_id` is always appended as a final tie-breaker, for stable pagination.
- Sorting by `priority` uses the logical order `low < medium < high < urgent`.
- Sorting by `dueDate` ascending places tasks without a due date **last**. Descending places them first.

### 2.9 Search

- `q`: 1–100 characters, trimmed.
- Case-insensitive, partial (substring) match.
- Regex metacharacters are escaped, so the query matches literally.
- Search is always combined with the owner scope and with any other filters.

### 2.10 HTTP Status Codes

| Status | Use |
|---|---|
| `200 OK` | Successful read, update, or action that returns a representation. |
| `201 Created` | Resource created. Body contains the resource. `Location` header points to it. |
| `202 Accepted` | Request accepted for asynchronous processing (forgot password). |
| `204 No Content` | Successful delete or logout with nothing to return. |
| `400 Bad Request` | Validation failure or malformed JSON. |
| `401 Unauthorized` | Missing, invalid or expired authentication, or invalid credentials. |
| `403 Forbidden` | Authenticated but not allowed (role, suspension, origin, guardrails). |
| `404 Not Found` | Resource missing **or not owned** by the caller. Unknown route. |
| `409 Conflict` | Uniqueness conflict. |
| `413 Payload Too Large` | Body or upload too large. |
| `415 Unsupported Media Type` | Wrong `Content-Type` or file type. |
| `422 Unprocessable Content` | Well-formed but violates a business rule (invalid reference, resource limit). |
| `429 Too Many Requests` | Rate limit or account lockout. Includes `Retry-After`. |
| `500 Internal Server Error` | Unexpected server fault (generic message). |
| `503 Service Unavailable` | Maintenance mode or database unavailable. |

**Delete convention:** `DELETE` returns `204` unless the operation has side effects the client must know about. Category deletion and project deletion return `200` with a summary.

### 2.11 Error Code Catalogue

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body, query or path failed validation (`details` lists fields). Includes malformed JSON and unknown keys. |
| 400 | `INVALID_RESET_TOKEN` | Password-reset token missing, invalid, used or expired. |
| 400 | `INVALID_CURRENT_PASSWORD` | Current password incorrect (password change, account deletion). |
| 401 | `UNAUTHENTICATED` | No access token. |
| 401 | `TOKEN_EXPIRED` | Access token expired. The client should call `POST /auth/refresh`. |
| 401 | `INVALID_TOKEN` | Access token malformed, bad signature, wrong issuer or audience, or stale `tokenVersion`. |
| 401 | `INVALID_CREDENTIALS` | Login failed (identical for unknown email and wrong password). |
| 401 | `REFRESH_TOKEN_INVALID` | Refresh token missing, unknown, expired, revoked, or reused. |
| 403 | `FORBIDDEN` | Role does not permit the operation. |
| 403 | `ACCOUNT_SUSPENDED` | The account is suspended. |
| 403 | `ORIGIN_NOT_ALLOWED` | Unsafe request from an origin outside the allowlist (CSRF defence). |
| 403 | `REGISTRATION_DISABLED` | Registration is temporarily closed by an administrator. |
| 403 | `CANNOT_MODIFY_SELF` | An admin attempted to change their own status. |
| 403 | `CANNOT_MODIFY_ADMIN` | An admin attempted to change another admin's status. |
| 403 | `LAST_ADMIN` | The only active admin attempted to delete their own account. |
| 404 | `NOT_FOUND` | Resource does not exist or is not owned by the caller. |
| 404 | `ROUTE_NOT_FOUND` | No such endpoint. |
| 409 | `EMAIL_TAKEN` | An account with this email already exists. |
| 409 | `DUPLICATE_NAME` | Category or project name already used by this user. |
| 413 | `PAYLOAD_TOO_LARGE` | Body > 100 KB or avatar > 2 MB. |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | Wrong content type, or avatar not JPEG/PNG/WebP. |
| 422 | `INVALID_REFERENCE` | `categoryId` or `projectId` missing, not owned, or the project is archived. |
| 422 | `RESOURCE_LIMIT_REACHED` | Per-user limit for tasks, projects, categories, subtasks or tags reached. |
| 429 | `RATE_LIMITED` | Too many requests. See `Retry-After`. |
| 429 | `TOO_MANY_ATTEMPTS` | Login temporarily locked after repeated failures. |
| 500 | `INTERNAL_ERROR` | Unexpected error. The message is generic. |
| 503 | `MAINTENANCE_MODE` | Platform in maintenance (non-admin callers). |
| 503 | `SERVICE_UNAVAILABLE` | Dependency (database) unavailable. |

### 2.12 Standard Errors

To avoid repetition, each endpoint below lists only its **specific** errors. In addition:

- **Every endpoint** may return `429 RATE_LIMITED` and `500 INTERNAL_ERROR`.
- **Every auth-required endpoint** may return `401 UNAUTHENTICATED`, `401 TOKEN_EXPIRED`, `401 INVALID_TOKEN`, `403 ACCOUNT_SUSPENDED` and `503 MAINTENANCE_MODE` (non-admins).
- **Every unsafe method** (`POST`/`PUT`/`PATCH`/`DELETE`) may return `403 ORIGIN_NOT_ALLOWED`, `413 PAYLOAD_TOO_LARGE` and `415 UNSUPPORTED_MEDIA_TYPE`.
- **Every endpoint with input** may return `400 VALIDATION_ERROR`.
- **Every admin endpoint** may return `403 FORBIDDEN`.

### 2.13 Rate Limits

| Scope | Limit | Key |
|---|---|---|
| All `/api/v1` routes (global) | 600 requests / 15 min | Client IP |
| `POST /auth/login` | 10 / 15 min per IP, plus a 15-minute lock after 5 consecutive failures for the submitted email (applied identically to unknown emails) | IP; account and email hash |
| `POST /auth/register` | 5 / hour | IP |
| `POST /auth/forgot-password` | 5 / hour per IP; 3 / hour per email (silently not sent beyond) | IP; email hash |
| `POST /auth/reset-password`, `POST /auth/reset-password/verify` | 10 / hour | IP |
| `POST /auth/refresh` | 60 / 15 min | IP |
| `PATCH /users/me/password` | 5 / 15 min | User |
| `DELETE /users/me` | 5 / hour | User |
| `PUT /users/me/avatar` | 10 / hour | User |
| `GET /users/me/export` | 3 / 24 h | User |

Responses include the IETF `RateLimit-*` headers. A `429` includes `Retry-After` (seconds).

### 2.14 Idempotency and Concurrency

- `GET`, `PUT`, `DELETE` and the action endpoints `complete`, `reopen` and `mark-all-read` are idempotent. Repeating them yields the same state.
- `POST` creation endpoints are not idempotent. The UI disables submit buttons while a request is pending.
- Concurrent updates follow last-write-wins at field level (`$set` of only the provided fields). Optimistic locking is not used in v1, since a single owner per resource makes conflicts rare.

---

## 3. Resource Representations

### 3.1 User (self)

```json
{
  "id": "6650a1f2c3d4e5f6a7b8c9d0",
  "name": "Amina Yusuf",
  "email": "amina@example.com",
  "role": "user",
  "status": "active",
  "avatarUrl": null,
  "bio": "",
  "jobTitle": "Product designer",
  "timezone": "Africa/Nairobi",
  "settings": { "...": "see 3.2" },
  "passwordChangedAt": "2026-11-20T10:00:00.000Z",
  "lastLoginAt": "2026-11-26T07:42:10.120Z",
  "createdAt": "2026-11-20T10:00:00.000Z",
  "updatedAt": "2026-11-26T07:42:10.120Z"
}
```

Never included: `passwordHash`, `tokenVersion`, `failedLoginAttempts`, `lockUntil`, reset fields, `suspension.suspendedBy`.

### 3.2 Settings

```json
{
  "theme": "system",
  "accentColor": "indigo",
  "weekStartsOn": 1,
  "timeFormat": "24h",
  "dateFormat": "medium",
  "notifications": {
    "dueSoon": true,
    "overdue": true,
    "reminders": true,
    "projectDeadlines": true,
    "dueSoonLeadHours": 24
  }
}
```

### 3.3 Task

```json
{
  "id": "6651b2e3d4c5b6a7f8e9d0c1",
  "title": "Prepare sprint review",
  "description": "Collect demo items from the team.",
  "status": "in_progress",
  "priority": "high",
  "dueDate": "2026-12-01T20:59:59.999Z",
  "allDay": true,
  "reminderAt": "2026-12-01T06:00:00.000Z",
  "completedAt": null,
  "isOverdue": false,
  "category": { "id": "6650c3...", "name": "Work", "color": "#6366F1" },
  "project": { "id": "6650d4...", "name": "Website Redesign", "color": "#0EA5E9" },
  "tags": ["sprint", "review"],
  "subtasks": [
    { "id": "6651b2...", "title": "Collect demo items", "isCompleted": true, "completedAt": "2026-11-25T09:00:00.000Z", "position": 0 },
    { "id": "6651b3...", "title": "Book the room", "isCompleted": false, "completedAt": null, "position": 1 }
  ],
  "subtaskProgress": { "completed": 1, "total": 2 },
  "createdAt": "2026-11-24T08:15:00.000Z",
  "updatedAt": "2026-11-25T09:00:00.000Z"
}
```

`category` and `project` are `null` when unassigned. Internal fields (`owner`, `priorityRank`, `notificationState`) are never returned.

### 3.4 Category

```json
{
  "id": "6650c3a1b2c3d4e5f6a7b8c9",
  "name": "Work",
  "color": "#6366F1",
  "icon": "briefcase",
  "description": "Everything job-related",
  "taskCount": 42,
  "openTaskCount": 17,
  "createdAt": "2026-11-20T10:05:00.000Z",
  "updatedAt": "2026-11-20T10:05:00.000Z"
}
```

### 3.5 Project

```json
{
  "id": "6650d4b2c3d4e5f6a7b8c9d0",
  "name": "Website Redesign",
  "description": "Q1 marketing site refresh.",
  "color": "#0EA5E9",
  "status": "active",
  "startDate": "2026-10-31T21:00:00.000Z",
  "deadline": "2026-12-20T20:59:59.999Z",
  "completedAt": null,
  "isOverdue": false,
  "progress": { "totalTasks": 24, "completedTasks": 9, "percent": 38 },
  "createdAt": "2026-11-01T09:00:00.000Z",
  "updatedAt": "2026-11-25T16:30:00.000Z"
}
```

`GET /projects/:projectId` adds `taskBreakdown: { todo, inProgress, completed, overdue }`.

### 3.6 Notification

```json
{
  "id": "6652e5c3d4e5f6a7b8c9d0e1",
  "type": "task_due_soon",
  "title": "Task due soon",
  "message": "\"Prepare sprint review\" is due in 24 hours.",
  "resourceType": "task",
  "resourceId": "6651b2e3d4c5b6a7f8e9d0c1",
  "link": "/tasks/6651b2e3d4c5b6a7f8e9d0c1",
  "isRead": false,
  "readAt": null,
  "createdAt": "2026-11-30T21:00:00.000Z"
}
```

- `type` is one of `task_due_soon`, `task_overdue`, `task_reminder`, `project_due_soon`, `account_security`, `system`.
- `resourceType` is `task`, `project` or `null`.
- `link` is a frontend route derived from `resourceType` and `resourceId` (`null` when there is no resource).

### 3.7 Session

```json
{
  "id": "6652f6d4e5f6a7b8c9d0e1f2",
  "userAgent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ...",
  "ipMasked": "203.0.113.xxx",
  "createdAt": "2026-11-20T10:00:00.000Z",
  "lastUsedAt": "2026-11-26T07:42:10.120Z",
  "expiresAt": "2026-11-27T10:00:00.000Z",
  "isCurrent": true
}
```

### 3.8 Admin User Summary and Detail

```json
{
  "id": "6650a1f2c3d4e5f6a7b8c9d0",
  "name": "Amina Yusuf",
  "email": "amina@example.com",
  "role": "user",
  "status": "active",
  "avatarUrl": null,
  "createdAt": "2026-11-20T10:00:00.000Z",
  "lastLoginAt": "2026-11-26T07:42:10.120Z",
  "lastActiveAt": "2026-11-26T08:01:00.000Z",
  "taskCount": 42
}
```

Detail (`GET /admin/users/:userId`) adds:

```json
{
  "counts": { "tasks": 42, "completedTasks": 25, "projects": 3, "categories": 5 },
  "activeSessionCount": 2,
  "suspension": null
}
```

When suspended: `"suspension": { "reason": "Spam content reported", "suspendedAt": "…", "suspendedBy": { "id": "…", "name": "Admin" } }`.

### 3.9 Audit Log Entry

```json
{
  "id": "6653a7e5f6a7b8c9d0e1f2a3",
  "action": "admin.user_suspended",
  "actor": { "id": "664f…", "name": "Platform Admin", "email": "admin@example.com" },
  "targetUser": { "id": "6650a1…", "name": "Amina Yusuf", "email": "amina@example.com" },
  "ipMasked": "198.51.100.xxx",
  "userAgent": "Mozilla/5.0 ...",
  "metadata": { "reason": "Spam content reported" },
  "createdAt": "2026-11-26T09:10:00.000Z"
}
```

If the referenced user has been deleted: `{ "id": "…", "name": null, "email": null, "deleted": true }`.

### 3.10 Platform Settings

```json
{
  "registrationEnabled": true,
  "maintenance": { "enabled": false, "message": "" },
  "announcement": { "enabled": false, "message": "", "variant": "info" },
  "limits": { "maxTasksPerUser": 10000, "maxProjectsPerUser": 200, "maxCategoriesPerUser": 100 },
  "updatedBy": { "id": "664f…", "name": "Platform Admin" },
  "updatedAt": "2026-11-26T09:00:00.000Z"
}
```

---

## 4. Endpoint Index

| # | Method | Path | Auth | Role | Section |
|---|---|---|:---:|:---:|---|
| 1 | GET | `/health` | — | — | 5.1 |
| 2 | GET | `/platform/public-settings` | — | — | 5.2 |
| 3 | POST | `/auth/register` | — | Guest | 6.1 |
| 4 | POST | `/auth/login` | — | Guest | 6.2 |
| 5 | POST | `/auth/logout` | Refresh cookie | Any | 6.3 |
| 6 | POST | `/auth/logout-all` | ✔ | User | 6.4 |
| 7 | POST | `/auth/refresh` | Refresh cookie | Any | 6.5 |
| 8 | POST | `/auth/forgot-password` | — | Any | 6.6 |
| 9 | POST | `/auth/reset-password/verify` | — | Any | 6.7 |
| 10 | POST | `/auth/reset-password` | — | Any | 6.8 |
| 11 | GET | `/users/me` | ✔ | User | 7.1 |
| 12 | PATCH | `/users/me` | ✔ | User | 7.2 |
| 13 | DELETE | `/users/me` | ✔ | User | 7.3 |
| 14 | PATCH | `/users/me/password` | ✔ | User | 7.4 |
| 15 | PUT | `/users/me/avatar` | ✔ | User | 7.5 |
| 16 | DELETE | `/users/me/avatar` | ✔ | User | 7.6 |
| 17 | GET | `/users/me/settings` | ✔ | User | 7.7 |
| 18 | PATCH | `/users/me/settings` | ✔ | User | 7.8 |
| 19 | GET | `/users/me/sessions` | ✔ | User | 7.9 |
| 20 | DELETE | `/users/me/sessions/:sessionId` | ✔ | User | 7.10 |
| 21 | GET | `/users/me/export` | ✔ | User | 7.11 |
| 22 | GET | `/tasks` | ✔ | User | 8.1 |
| 23 | POST | `/tasks` | ✔ | User | 8.2 |
| 24 | GET | `/tasks/tags` | ✔ | User | 8.3 |
| 25 | GET | `/tasks/:taskId` | ✔ | User | 8.4 |
| 26 | PATCH | `/tasks/:taskId` | ✔ | User | 8.5 |
| 27 | DELETE | `/tasks/:taskId` | ✔ | User | 8.6 |
| 28 | POST | `/tasks/:taskId/complete` | ✔ | User | 8.7 |
| 29 | POST | `/tasks/:taskId/reopen` | ✔ | User | 8.8 |
| 30 | POST | `/tasks/:taskId/subtasks` | ✔ | User | 8.9 |
| 31 | PATCH | `/tasks/:taskId/subtasks/:subtaskId` | ✔ | User | 8.10 |
| 32 | DELETE | `/tasks/:taskId/subtasks/:subtaskId` | ✔ | User | 8.11 |
| 33 | PUT | `/tasks/:taskId/subtasks/order` | ✔ | User | 8.12 |
| 34 | GET | `/categories` | ✔ | User | 9.1 |
| 35 | POST | `/categories` | ✔ | User | 9.2 |
| 36 | GET | `/categories/:categoryId` | ✔ | User | 9.3 |
| 37 | PATCH | `/categories/:categoryId` | ✔ | User | 9.4 |
| 38 | DELETE | `/categories/:categoryId` | ✔ | User | 9.5 |
| 39 | GET | `/projects` | ✔ | User | 10.1 |
| 40 | POST | `/projects` | ✔ | User | 10.2 |
| 41 | GET | `/projects/:projectId` | ✔ | User | 10.3 |
| 42 | PATCH | `/projects/:projectId` | ✔ | User | 10.4 |
| 43 | DELETE | `/projects/:projectId` | ✔ | User | 10.5 |
| 44 | GET | `/calendar` | ✔ | User | 11.1 |
| 45 | GET | `/calendar/upcoming` | ✔ | User | 11.2 |
| 46 | GET | `/notifications` | ✔ | User | 12.1 |
| 47 | GET | `/notifications/unread-count` | ✔ | User | 12.2 |
| 48 | PATCH | `/notifications/:notificationId` | ✔ | User | 12.3 |
| 49 | POST | `/notifications/mark-all-read` | ✔ | User | 12.4 |
| 50 | DELETE | `/notifications/:notificationId` | ✔ | User | 12.5 |
| 51 | DELETE | `/notifications` | ✔ | User | 12.6 |
| 52 | GET | `/analytics/overview` | ✔ | User | 13.1 |
| 53 | GET | `/analytics/productivity` | ✔ | User | 13.2 |
| 54 | GET | `/analytics/distribution` | ✔ | User | 13.3 |
| 55 | GET | `/analytics/completion` | ✔ | User | 13.4 |
| 56 | GET | `/admin/stats` | ✔ | Admin | 14.1 |
| 57 | GET | `/admin/users` | ✔ | Admin | 14.2 |
| 58 | GET | `/admin/users/:userId` | ✔ | Admin | 14.3 |
| 59 | PATCH | `/admin/users/:userId/status` | ✔ | Admin | 14.4 |
| 60 | GET | `/admin/settings` | ✔ | Admin | 14.5 |
| 61 | PATCH | `/admin/settings` | ✔ | Admin | 14.6 |
| 62 | GET | `/admin/activity` | ✔ | Admin | 14.7 |

"User" in the Role column means any authenticated account (`user` or `admin`), acting on its **own** workspace.

---

## 5. System

### 5.1 `GET /health` — Health check

| Aspect | Detail |
|---|---|
| Description | Liveness and readiness for Render health checks and uptime monitors. Not rate-limited by the global limiter. |
| Auth / Authorization | None |
| Parameters / Body | None |

**200 OK**

```json
{ "success": true, "data": { "status": "ok", "database": "connected", "uptimeSeconds": 86400, "version": "1.0.0", "timestamp": "2026-11-26T09:00:00.000Z" } }
```

**Errors:** `503 SERVICE_UNAVAILABLE` when the database connection is not ready (`data` omitted, error envelope returned).

### 5.2 `GET /platform/public-settings` — Public platform flags

| Aspect | Detail |
|---|---|
| Description | Public subset of platform settings needed before login (registration open, maintenance, announcement). Cached by the server for 60 s. |
| Auth / Authorization | None |

**200 OK**

```json
{ "success": true, "data": { "registrationEnabled": true, "maintenance": { "enabled": false, "message": "" }, "announcement": { "enabled": false, "message": "", "variant": "info" } } }
```

**Errors:** standard only.

---

## 6. Authentication

### 6.1 `POST /auth/register` — Register

| Aspect | Detail |
|---|---|
| Description | Creates an **active** `user` account and signs the user in immediately. No approval step. |
| Auth / Authorization | None (guest). Rate limit 5/hour/IP. |

**Request body**

```json
{ "name": "Amina Yusuf", "email": "amina@example.com", "password": "S3cure-pass", "timezone": "Africa/Nairobi" }
```

| Field | Rules |
|---|---|
| `name` | Required, string, trimmed, 2–60 chars. |
| `email` | Required, valid email, ≤ 254 chars. Normalised to lowercase. |
| `password` | Required, 8–72 chars, ≤ 72 UTF-8 bytes, at least one letter and one digit. |
| `timezone` | Optional, valid IANA zone. Defaults to `UTC`. |

**201 Created** — sets the `mt_access` and `mt_refresh` cookies (session cookie, 7-day server lifetime).

```json
{ "success": true, "data": { "user": { "id": "6650a1…", "name": "Amina Yusuf", "email": "amina@example.com", "role": "user", "status": "active", "...": "User (3.1)" } } }
```

**Errors:** `403 REGISTRATION_DISABLED`, `409 EMAIL_TAKEN`, `503 MAINTENANCE_MODE`.

### 6.2 `POST /auth/login` — Log in

| Aspect | Detail |
|---|---|
| Description | Verifies credentials, creates a session, sets cookies, resets the failed-attempt counter, updates `lastLoginAt`, writes the `auth.login` audit entry. |
| Auth / Authorization | None (guest). Rate limit 10/15 min/IP. Account lockout. |

**Request body**

```json
{ "email": "amina@example.com", "password": "S3cure-pass", "rememberMe": true }
```

| Field | Rules |
|---|---|
| `email` | Required, email format. |
| `password` | Required, 1–72 chars (policy not re-checked at login). |
| `rememberMe` | Optional boolean, default `false`. `true` = 30-day persistent refresh cookie. `false` = browser-session cookie with a 7-day server-side maximum. |

**200 OK** — sets cookies.

```json
{ "success": true, "data": { "user": { "...": "User (3.1)" } } }
```

**Errors:**

- `401 INVALID_CREDENTIALS` — unknown email or wrong password. Records `auth.login_failed` and increments the counter.
- `429 TOO_MANY_ATTEMPTS` — account locked.
- `403 ACCOUNT_SUSPENDED` — only returned **after** a correct password.
- `503 MAINTENANCE_MODE` — correct credentials, non-admin, maintenance on. No session is created.

### 6.3 `POST /auth/logout` — Log out current session

| Aspect | Detail |
|---|---|
| Description | Revokes the session identified by `mt_refresh` (`revokedReason: logout`) and clears both cookies. Works even when the access token has expired. Idempotent. |
| Auth / Authorization | `mt_refresh` cookie if present. Otherwise the call is a no-op that still clears cookies. |
| Body | None |

**204 No Content** with `Set-Cookie` headers clearing `mt_access` and `mt_refresh`.

**Errors:** standard only.

### 6.4 `POST /auth/logout-all` — Log out everywhere

| Aspect | Detail |
|---|---|
| Description | Revokes all of the user's sessions (`logout_all`), increments `tokenVersion`, clears cookies on this device, writes an audit entry. |
| Auth / Authorization | Auth required. Any role. |
| Body | None |

**204 No Content**.

**Errors:** standard only.

### 6.5 `POST /auth/refresh` — Rotate tokens

| Aspect | Detail |
|---|---|
| Description | Validates `mt_refresh`, rotates it (new token, old hash kept as `previousTokenHash`), and issues a new access token. Presenting the previous token within 10 s of rotation returns success without another rotation (multi-tab grace). Presenting it after the grace window, or presenting any older token, revokes the session (`reuse_detected`) and writes `auth.refresh_reuse_detected`. |
| Auth / Authorization | `mt_refresh` cookie (path-scoped to `/api/v1/auth`). Rate limit 60/15 min/IP. |
| Body | None |

**200 OK** — sets new `mt_access` and `mt_refresh` cookies.

```json
{ "success": true, "data": { "user": { "...": "User (3.1)" } } }
```

**Errors:**

- `401 REFRESH_TOKEN_INVALID` — missing, unknown, expired, revoked or reused. Cookies are cleared.
- `403 ACCOUNT_SUSPENDED`.
- `503 MAINTENANCE_MODE` — non-admin.

### 6.6 `POST /auth/forgot-password` — Request reset link

| Aspect | Detail |
|---|---|
| Description | If an active account exists for the email, generates a 256-bit random token, stores its SHA-256 hash with a 30-minute expiry (replacing any previous token), and emails `${CLIENT_URL}/reset-password?token=<token>`. The response is identical whether or not the account exists. Email is sent asynchronously after the response. |
| Auth / Authorization | None. Rate limits 5/hour/IP and 3/hour/email. |

**Request body:** `{ "email": "amina@example.com" }`

**202 Accepted**

```json
{ "success": true, "data": { "message": "If an account exists for this email, a password reset link has been sent." } }
```

**Errors:** standard only. Unknown emails and suspended accounts never produce an error.

### 6.7 `POST /auth/reset-password/verify` — Check reset token

| Aspect | Detail |
|---|---|
| Description | Lets the reset page validate a token before showing the form. A POST body is used so the token never appears in server access logs as a query string. |
| Auth / Authorization | None. Rate limit 10/hour/IP. |

**Request body:** `{ "token": "q2V…43 base64url chars" }` (required, 43 chars, base64url).

**200 OK:** `{ "success": true, "data": { "valid": true, "expiresAt": "2026-11-26T10:30:00.000Z" } }`

**Errors:** `400 INVALID_RESET_TOKEN`.

### 6.8 `POST /auth/reset-password` — Set new password

| Aspect | Detail |
|---|---|
| Description | In one transaction: sets the new password, clears the reset fields, increments `tokenVersion`, revokes **all** sessions (`password_reset`), creates an `account_security` notification, and writes `auth.password_reset_completed`. A confirmation email is sent after commit. The user is **not** signed in automatically. |
| Auth / Authorization | None. Rate limit 10/hour/IP. |

**Request body:** `{ "token": "…", "password": "N3w-secure-pass" }`. The password follows the policy in 6.1.

**200 OK:** `{ "success": true, "data": { "message": "Your password has been reset. Please sign in." } }`

**Errors:** `400 INVALID_RESET_TOKEN`.

---

## 7. Users (Self-Service)

All endpoints act on the authenticated user only. No endpoint accepts a user ID.

### 7.1 `GET /users/me` — Current user

| Aspect | Detail |
|---|---|
| Description | Returns the signed-in user. Used by the SPA on boot to restore the session. |
| Auth / Authorization | Auth required. |

**200 OK:** `{ "success": true, "data": { "user": { "...": "User (3.1)" } } }`

**Errors:** standard only.

### 7.2 `PATCH /users/me` — Update profile

**Request body** (at least one field; unknown keys rejected):

```json
{ "name": "Amina Y.", "jobTitle": "Lead designer", "bio": "Design, coffee, running.", "timezone": "Europe/Berlin" }
```

| Field | Rules |
|---|---|
| `name` | 2–60 chars, trimmed. |
| `jobTitle` | 0–100 chars. |
| `bio` | 0–280 chars. |
| `timezone` | Valid IANA zone. |

`email`, `role` and `status` are **not** accepted (`400 VALIDATION_ERROR`).

**200 OK:** `{ "success": true, "data": { "user": { "...": "User (3.1)" } } }`

**Errors:** standard only.

### 7.3 `DELETE /users/me` — Delete account

| Aspect | Detail |
|---|---|
| Description | Permanently deletes the account and all workspace data in a transaction (see [DATABASE-DESIGN.md §6](DATABASE-DESIGN.md#6-referential-integrity-and-cascade-rules)). Clears cookies. Rate limit 5/hour/user. |
| Auth / Authorization | Auth required. |

**Request body:** `{ "password": "S3cure-pass", "confirmation": "DELETE" }` (`confirmation` must equal `DELETE` exactly).

**204 No Content**.

**Errors:** `400 INVALID_CURRENT_PASSWORD`, `403 LAST_ADMIN`.

### 7.4 `PATCH /users/me/password` — Change password

| Aspect | Detail |
|---|---|
| Description | Verifies the current password, sets the new one, increments `tokenVersion`, revokes all **other** sessions (`password_change`), re-issues cookies for the current session, creates an `account_security` notification, and writes an audit entry. Rate limit 5/15 min/user. |
| Auth / Authorization | Auth required. |

**Request body:** `{ "currentPassword": "S3cure-pass", "newPassword": "N3w-secure-pass" }`. `newPassword` follows the policy and must differ from `currentPassword`.

**200 OK** with new cookies: `{ "success": true, "data": { "message": "Password updated. Other devices have been signed out." } }`

**Errors:** `400 INVALID_CURRENT_PASSWORD`.

### 7.5 `PUT /users/me/avatar` — Upload avatar

| Aspect | Detail |
|---|---|
| Description | Accepts one image, verifies the file signature (magic bytes), strips metadata, crops it to a 256 × 256 square, stores it in object storage, replaces and deletes any previous avatar. Rate limit 10/hour/user. |
| Auth / Authorization | Auth required. |
| Content type | `multipart/form-data` with one file field `avatar`. JPEG, PNG or WebP, ≤ 2 MB. |

**200 OK:** `{ "success": true, "data": { "avatarUrl": "https://<storage-host>/avatars/6650a1….webp" } }`

**Errors:** `413 PAYLOAD_TOO_LARGE`, `415 UNSUPPORTED_MEDIA_TYPE`, `400 VALIDATION_ERROR` (missing file or more than one file).

### 7.6 `DELETE /users/me/avatar` — Remove avatar

Deletes the stored file and sets `avatar` to `null`. Auth required.

**204 No Content**. Idempotent.

**Errors:** standard only.

### 7.7 `GET /users/me/settings` — Get settings

Auth required.

**200 OK:** `{ "success": true, "data": { "settings": { "...": "Settings (3.2)" } } }`

### 7.8 `PATCH /users/me/settings` — Update settings

| Aspect | Detail |
|---|---|
| Description | Deep-partial update of settings. Only the provided keys change. |
| Auth / Authorization | Auth required. |

**Request body example:** `{ "theme": "dark", "notifications": { "dueSoonLeadHours": 3 } }`

| Field | Rules |
|---|---|
| `theme` | `light`, `dark` or `system`. |
| `accentColor` | `indigo`, `blue`, `emerald`, `rose`, `amber` or `violet`. |
| `weekStartsOn` | `0` or `1`. |
| `timeFormat` | `12h` or `24h`. |
| `dateFormat` | `medium`, `dmy`, `mdy` or `iso` (added in Phase 02). |
| `notifications.dueSoon`, `.overdue`, `.reminders`, `.projectDeadlines` | booleans |
| `notifications.dueSoonLeadHours` | `1`, `3`, `6`, `12`, `24` or `48`. |

**200 OK:** `{ "success": true, "data": { "settings": { "...": "Settings (3.2)" } } }`

**Errors:** standard only.

### 7.9 `GET /users/me/sessions` — List active sessions

Returns non-revoked, unexpired sessions, newest `lastUsedAt` first, with `isCurrent` marking the caller's session (from the JWT `sid`). Auth required.

**200 OK:** `{ "success": true, "data": [ { "...": "Session (3.7)" } ] }`

### 7.10 `DELETE /users/me/sessions/:sessionId` — Revoke a session

| Aspect | Detail |
|---|---|
| Description | Revokes one of the caller's sessions (`user_revoked`). Revoking the current session also clears cookies (equivalent to logout). The revoked device's access token stops working within at most 15 minutes, when its next refresh fails. |
| Auth / Authorization | Auth required. Session must belong to the caller. |
| Path params | `sessionId` — ObjectId. |

**204 No Content**.

**Errors:** `404 NOT_FOUND`.

### 7.11 `GET /users/me/export` — Export my data

| Aspect | Detail |
|---|---|
| Description | Streams a JSON file containing the caller's data. Rate limit 3/24 h/user. |
| Auth / Authorization | Auth required. |
| Response headers | `Content-Type: application/json`, `Content-Disposition: attachment; filename="my-todo-export-YYYY-MM-DD.json"`. |

**200 OK** (raw file, **not** wrapped in the envelope):

```json
{
  "format": "my-todo-export",
  "formatVersion": 1,
  "exportedAt": "2026-11-26T09:00:00.000Z",
  "user": { "...": "User (3.1) without internal fields" },
  "categories": [],
  "projects": [],
  "tasks": [],
  "notifications": []
}
```

**Errors:** standard only.

---

## 8. Tasks

### 8.1 `GET /tasks` — List, search and filter tasks

| Aspect | Detail |
|---|---|
| Description | Paginated list of the caller's tasks with search, filters, views and sorting. |
| Auth / Authorization | Auth required. Owner-scoped. |

**Query parameters**

| Param | Type | Default | Description |
|---|---|---|---|
| `page`, `limit` | integer | 1, 20 | Pagination (§2.6). |
| `q` | string 1–100 | — | Search in `title` and `description` (§2.9). |
| `view` | `all` \| `today` \| `overdue` \| `upcoming` \| `completed` | `all` | Preset filter (see below). Combined with other filters using AND. |
| `status` | csv of `todo`, `in_progress`, `completed` | — | Status filter. |
| `priority` | csv of `low`, `medium`, `high`, `urgent` | — | Priority filter. |
| `categoryId` | ObjectId \| `none` | — | Category filter. |
| `projectId` | ObjectId \| `none` | — | Project filter. |
| `tags` | csv, ≤ 10 tags | — | Matches tasks having **any** listed tag. |
| `dueFrom`, `dueTo` | `YYYY-MM-DD` | — | Inclusive local-date range on `dueDate`. |
| `hasDueDate` | boolean | — | `false` = no due date. `true` = has one. |
| `completedFrom`, `completedTo` | `YYYY-MM-DD` | — | Inclusive local-date range on `completedAt`. |
| `upcomingDays` | integer 1–30 | 7 | Horizon for `view=upcoming`. |
| `sort` | csv | per view | Allowed fields: `createdAt`, `updatedAt`, `dueDate`, `priority`, `title`, `completedAt`. |

**View definitions** (user's time zone; *open* = `todo` or `in_progress`):

| `view` | Implicit filter | Default sort |
|---|---|---|
| `all` | none | `-createdAt` |
| `today` | open AND `dueDate` within today | `dueDate,-priority` |
| `overdue` | open AND `dueDate < now` | `dueDate` |
| `upcoming` | open AND `dueDate` in (end of today, end of today + `upcomingDays` days] | `dueDate` |
| `completed` | `status = completed` | `-completedAt` |

A task due earlier today, whose time has passed, appears in both `today` and `overdue`, by definition.

**200 OK**

```json
{ "success": true, "data": [ { "...": "Task (3.3)" } ], "meta": { "page": 1, "limit": 20, "totalItems": 57, "totalPages": 3, "hasNextPage": true, "hasPrevPage": false } }
```

**Errors:** standard only (`400 VALIDATION_ERROR` for unknown params, bad enums, invalid dates, `dueFrom > dueTo`).

### 8.2 `POST /tasks` — Create task

**Request body**

```json
{
  "title": "Prepare sprint review",
  "description": "Collect demo items from the team.",
  "status": "todo",
  "priority": "high",
  "dueDate": "2026-12-01T20:59:59.999Z",
  "allDay": true,
  "reminderAt": "2026-12-01T06:00:00.000Z",
  "categoryId": "6650c3a1b2c3d4e5f6a7b8c9",
  "projectId": "6650d4b2c3d4e5f6a7b8c9d0",
  "tags": ["sprint", "review"],
  "subtasks": [{ "title": "Collect demo items" }, { "title": "Book the room" }]
}
```

| Field | Rules |
|---|---|
| `title` | Required, 1–200 chars, trimmed. |
| `description` | Optional, ≤ 5,000 chars. |
| `status` | Optional, default `todo`. `completed` sets `completedAt = now`. |
| `priority` | Optional, default `medium`. |
| `dueDate` | Optional ISO date-time or `null`. |
| `allDay` | Optional boolean, default `false`. Ignored (stored `false`) when `dueDate` is `null`. |
| `reminderAt` | Optional ISO date-time or `null`. Must be in the future, and ≤ `dueDate` when `dueDate` is set. |
| `categoryId`, `projectId` | Optional ObjectId or `null`. Must be owned by the caller. The project must not be archived. |
| `tags` | Optional, ≤ 20 unique strings, each 1–30 chars, matching `^[a-z0-9][a-z0-9 _-]*$` after lowercasing and trimming. |
| `subtasks` | Optional, ≤ 50 items of `{ "title": 1–200 chars, "isCompleted"?: boolean }`. |

**201 Created** — `Location: /api/v1/tasks/<id>`, `{ "success": true, "data": { "...": "Task (3.3)" } }`

**Errors:** `422 INVALID_REFERENCE`, `422 RESOURCE_LIMIT_REACHED`.

### 8.3 `GET /tasks/tags` — Tag suggestions

| Aspect | Detail |
|---|---|
| Description | Distinct tags across the caller's tasks with usage counts, for autocomplete and tag filters. Top 100 by count. |
| Query | `q` (optional prefix, 1–30 chars). |

**200 OK:** `{ "success": true, "data": [ { "name": "sprint", "count": 12 }, { "name": "review", "count": 4 } ] }`

### 8.4 `GET /tasks/:taskId` — Get task

| Aspect | Detail |
|---|---|
| Path params | `taskId` — ObjectId. |

**200 OK:** `{ "success": true, "data": { "...": "Task (3.3)" } }`

**Errors:** `404 NOT_FOUND`.

### 8.5 `PATCH /tasks/:taskId` — Update task

| Aspect | Detail |
|---|---|
| Description | Partial update. Any field from 8.2 except `subtasks` (which have their own endpoints). At least one field is required. Status transitions apply BR-06. Changing `dueDate` resets due-soon and overdue notification state. Changing `reminderAt` resets the reminder state. |

**Request body example:** `{ "status": "in_progress", "priority": "urgent", "dueDate": null }`

**200 OK:** `{ "success": true, "data": { "...": "Task (3.3)" } }`

**Errors:** `404 NOT_FOUND`, `422 INVALID_REFERENCE`, `422 RESOURCE_LIMIT_REACHED` (tags).

### 8.6 `DELETE /tasks/:taskId` — Delete task

Deletes the task and its notifications (transaction).

**204 No Content**.

**Errors:** `404 NOT_FOUND`.

### 8.7 `POST /tasks/:taskId/complete` — Mark completed

Sets `status = completed` and `completedAt = now`. If already completed, it returns the task unchanged (idempotent). No body.

**200 OK:** Task.

**Errors:** `404 NOT_FOUND`.

### 8.8 `POST /tasks/:taskId/reopen` — Reopen

Sets `status = todo`, clears `completedAt`, and resets all `notificationState` fields. If the task is not completed, it returns the task unchanged (idempotent). No body.

**200 OK:** Task.

**Errors:** `404 NOT_FOUND`.

### 8.9 `POST /tasks/:taskId/subtasks` — Add subtask

**Body:** `{ "title": "Book the room" }` (1–200 chars). Appended with the next `position`.

**201 Created:** full Task (3.3), so the client cache updates in one step.

**Errors:** `404 NOT_FOUND`, `422 RESOURCE_LIMIT_REACHED` (more than 50 subtasks).

### 8.10 `PATCH /tasks/:taskId/subtasks/:subtaskId` — Update subtask

**Body:** `{ "title"?: string 1–200, "isCompleted"?: boolean }` (at least one). Toggling sets or clears `completedAt`.

**200 OK:** full Task.

**Errors:** `404 NOT_FOUND` (task or subtask).

### 8.11 `DELETE /tasks/:taskId/subtasks/:subtaskId` — Delete subtask

Removes the subtask and re-compacts positions.

**200 OK:** full Task.

**Errors:** `404 NOT_FOUND`.

### 8.12 `PUT /tasks/:taskId/subtasks/order` — Reorder subtasks

**Body:** `{ "subtaskIds": ["6651b3…", "6651b2…"] }`. It must be an exact permutation of the task's current subtask IDs.

**200 OK:** full Task with updated `position` values.

**Errors:** `404 NOT_FOUND`, `400 VALIDATION_ERROR` (not a permutation).

---

## 9. Categories

### 9.1 `GET /categories` — List categories

| Aspect | Detail |
|---|---|
| Description | All of the caller's categories (≤ 100) with `taskCount` and `openTaskCount`. Not paginated. |
| Query | `sort` — `name` (default), `-name`, `createdAt`, `-createdAt`. |

**200 OK:** `{ "success": true, "data": [ { "...": "Category (3.4)" } ] }`

### 9.2 `POST /categories` — Create category

**Body:** `{ "name": "Health", "color": "#10B981", "icon": "heart", "description": "Workouts and appointments" }`

| Field | Rules |
|---|---|
| `name` | Required, 1–50 chars. Unique per user, case-insensitive. |
| `color` | Required, `^#[0-9A-Fa-f]{6}$`. |
| `icon` | Optional, allowlisted icon name (see [DATABASE-DESIGN.md §4.3](DATABASE-DESIGN.md#43-categories)). |
| `description` | Optional, ≤ 200 chars. |

**201 Created:** Category (counts are `0`).

**Errors:** `409 DUPLICATE_NAME`, `422 RESOURCE_LIMIT_REACHED`.

### 9.3 `GET /categories/:categoryId` — Get category

**200 OK:** Category with counts.

**Errors:** `404 NOT_FOUND`.

### 9.4 `PATCH /categories/:categoryId` — Update category

**Body:** any of `name`, `color`, `icon`, `description` (at least one, same rules).

**200 OK:** Category.

**Errors:** `404 NOT_FOUND`, `409 DUPLICATE_NAME`.

### 9.5 `DELETE /categories/:categoryId` — Delete category

Un-assigns the category from the caller's tasks and deletes it (transaction).

**200 OK:** `{ "success": true, "data": { "id": "6650c3…", "affectedTaskCount": 42 } }`

**Errors:** `404 NOT_FOUND`.

---

## 10. Projects

### 10.1 `GET /projects` — List projects

| Param | Type | Default | Description |
|---|---|---|---|
| `page`, `limit` | integer | 1, 20 | Pagination. |
| `q` | string 1–100 | — | Search in project `name`. |
| `status` | csv of project statuses | all except `archived` | Status filter. Include `archived` explicitly to see archived projects. |
| `sort` | csv | `-createdAt` | Allowed: `createdAt`, `updatedAt`, `name`, `deadline`. |

**200 OK:** paginated array of Project (3.5), including `progress`.

### 10.2 `POST /projects` — Create project

**Body:** `{ "name": "Website Redesign", "description": "Q1 marketing site refresh.", "color": "#0EA5E9", "status": "planning", "startDate": "2026-11-01", "deadline": "2026-12-20" }`

| Field | Rules |
|---|---|
| `name` | Required, 1–100 chars, unique per user (case-insensitive). |
| `description` | Optional, ≤ 2,000 chars. |
| `color` | Optional hex, default `#0EA5E9`. |
| `status` | Optional, default `active`. One of `planning`, `active`, `on_hold`, `completed`, `archived`. |
| `startDate`, `deadline` | Optional `YYYY-MM-DD` (local dates) or `null`. Stored as start of day and end of day in the user's zone. `deadline ≥ startDate`. |

**201 Created:** Project.

**Errors:** `409 DUPLICATE_NAME`, `422 RESOURCE_LIMIT_REACHED`.

### 10.3 `GET /projects/:projectId` — Get project

**200 OK:** Project with `progress` and `taskBreakdown`.

**Errors:** `404 NOT_FOUND`.

The project's tasks are fetched with `GET /tasks?projectId=:projectId`.

### 10.4 `PATCH /projects/:projectId` — Update project

**Body:** any field from 10.2 (at least one). Setting `status: completed` sets `completedAt`. Leaving `completed` clears it. Changing `deadline` resets the deadline notification state.

**200 OK:** Project.

**Errors:** `404 NOT_FOUND`, `409 DUPLICATE_NAME`.

### 10.5 `DELETE /projects/:projectId` — Delete project

| Aspect | Detail |
|---|---|
| Query | `taskStrategy` — `unassign` (default) or `delete`. |
| Description | Applies the strategy and deletes the project and related notifications in one transaction. |

**200 OK:** `{ "success": true, "data": { "id": "6650d4…", "taskStrategy": "unassign", "affectedTaskCount": 24 } }`

**Errors:** `404 NOT_FOUND`.

---

## 11. Calendar

### 11.1 `GET /calendar` — Calendar items for a date range

| Param | Type | Rules |
|---|---|---|
| `from` | `YYYY-MM-DD` | Required. Local date. |
| `to` | `YYYY-MM-DD` | Required. `to ≥ from`, range ≤ 42 days (a 6-week month grid). |
| `include` | csv of `tasks`, `projects` | Default both. |
| `showCompleted` | boolean | Default `true`. |

**200 OK**

```json
{
  "success": true,
  "data": {
    "from": "2026-11-30",
    "to": "2027-01-10",
    "timezone": "Africa/Nairobi",
    "items": [
      { "type": "task", "id": "6651b2…", "date": "2026-12-01", "title": "Prepare sprint review", "dueDate": "2026-12-01T20:59:59.999Z", "allDay": true, "status": "in_progress", "priority": "high", "isOverdue": false, "color": "#6366F1", "projectId": "6650d4…", "categoryId": "6650c3…" },
      { "type": "project_deadline", "id": "6650d4…", "date": "2026-12-20", "title": "Website Redesign", "deadline": "2026-12-20T20:59:59.999Z", "status": "active", "isOverdue": false, "color": "#0EA5E9" }
    ]
  }
}
```

`date` is the item's local date in the user's zone. `color` is the category colour for tasks (`null` when uncategorised) and the project colour for deadlines. Items are sorted by `dueDate`/`deadline`.

**Errors:** standard only.

### 11.2 `GET /calendar/upcoming` — Upcoming deadlines agenda

| Param | Type | Default | Rules |
|---|---|---|---|
| `days` | integer | 7 | 1–30. Horizon starts **now**. |
| `limit` | integer | 50 | 1–100. Maximum total items. |

Returns open tasks with `dueDate` in `(now, end of day today + days]` and non-completed, non-archived project deadlines in the same window, grouped by local date. Also returns the current overdue count.

**200 OK**

```json
{
  "success": true,
  "data": {
    "timezone": "Africa/Nairobi",
    "overdueCount": 3,
    "days": [
      { "date": "2026-11-27", "items": [ { "type": "task", "id": "…", "title": "…", "dueDate": "…", "allDay": false, "priority": "urgent", "color": null } ] },
      { "date": "2026-11-29", "items": [ { "type": "project_deadline", "id": "…", "title": "…", "deadline": "…", "color": "#0EA5E9" } ] }
    ]
  }
}
```

**Errors:** standard only.

---

## 12. Notifications

### 12.1 `GET /notifications` — List notifications

| Param | Type | Default | Description |
|---|---|---|---|
| `page`, `limit` | integer | 1, 20 | Pagination. |
| `isRead` | boolean | — | Filter by read state. |
| `type` | csv of notification types | — | Type filter. |

Sorted by `-createdAt`.

**200 OK:** paginated array of Notification (3.6).

### 12.2 `GET /notifications/unread-count` — Unread count

Polled every 60 s by the SPA while the tab is visible.

**200 OK:** `{ "success": true, "data": { "count": 4 } }`

### 12.3 `PATCH /notifications/:notificationId` — Mark read or unread

**Body:** `{ "isRead": true }` (required boolean). Sets or clears `readAt`.

**200 OK:** Notification.

**Errors:** `404 NOT_FOUND`.

### 12.4 `POST /notifications/mark-all-read` — Mark all as read

No body. Idempotent.

**200 OK:** `{ "success": true, "data": { "updatedCount": 4 } }`

### 12.5 `DELETE /notifications/:notificationId` — Delete one

**204 No Content**.

**Errors:** `404 NOT_FOUND`.

### 12.6 `DELETE /notifications` — Bulk delete

| Param | Rules |
|---|---|
| `scope` | **Required.** `read` (delete all read notifications) or `all`. Making it required prevents accidental mass deletion. |

**200 OK:** `{ "success": true, "data": { "deletedCount": 12 } }`

**Errors:** `400 VALIDATION_ERROR` (missing or invalid `scope`).

---

## 13. Analytics

All analytics are computed live from the caller's tasks, in the caller's time zone.

### 13.1 `GET /analytics/overview` — Dashboard counters

No parameters.

**200 OK**

```json
{
  "success": true,
  "data": {
    "totals": { "total": 120, "todo": 38, "inProgress": 12, "completed": 70, "open": 50, "overdue": 5, "dueToday": 4 },
    "completionRate": 58,
    "completedToday": 3,
    "completedThisWeek": 14,
    "currentStreakDays": 6
  }
}
```

`completionRate` = round(100 × completed ÷ total), or `0` when `total = 0`. `overdue` and `dueToday` can overlap (see 8.1). The dashboard label "Pending" shows `totals.todo`.

### 13.2 `GET /analytics/productivity` — Created vs completed series

| Param | Type | Default | Rules |
|---|---|---|---|
| `granularity` | `day` \| `week` \| `month` | `day` | — |
| `from`, `to` | `YYYY-MM-DD` | day: last 14 days; week: last 12 weeks; month: last 12 months | Max span: 90 days (day), 52 weeks (week), 24 months (month). |

Weeks start on the user's `weekStartsOn`. Buckets with no activity are returned with zeros (continuous series).

**200 OK**

```json
{
  "success": true,
  "data": {
    "granularity": "day",
    "from": "2026-11-13",
    "to": "2026-11-26",
    "timezone": "Africa/Nairobi",
    "series": [
      { "period": "2026-11-13", "created": 4, "completed": 2 },
      { "period": "2026-11-14", "created": 0, "completed": 3 }
    ],
    "totals": { "created": 41, "completed": 36 }
  }
}
```

`period` is the bucket's first local date (`YYYY-MM-DD`). For months it is the first day of the month.

### 13.3 `GET /analytics/distribution` — Task distribution

| Param | Type | Default | Rules |
|---|---|---|---|
| `scope` | `all` \| `open` | `all` | `open` restricts to `todo` and `in_progress`. |

**200 OK**

```json
{
  "success": true,
  "data": {
    "scope": "all",
    "byStatus": [ { "key": "todo", "count": 38 }, { "key": "in_progress", "count": 12 }, { "key": "completed", "count": 70 } ],
    "byPriority": [ { "key": "low", "count": 20 }, { "key": "medium", "count": 60 }, { "key": "high", "count": 30 }, { "key": "urgent", "count": 10 } ],
    "byCategory": [ { "id": "6650c3…", "name": "Work", "color": "#6366F1", "count": 42 }, { "id": null, "name": "Uncategorised", "color": null, "count": 18 } ],
    "byProject": [ { "id": "6650d4…", "name": "Website Redesign", "color": "#0EA5E9", "count": 24 }, { "id": null, "name": "No project", "color": null, "count": 70 } ]
  }
}
```

### 13.4 `GET /analytics/completion` — Completion statistics

| Param | Type | Default | Rules |
|---|---|---|---|
| `from`, `to` | `YYYY-MM-DD` | last 30 days | Span ≤ 366 days. |

**200 OK**

```json
{
  "success": true,
  "data": {
    "from": "2026-10-28",
    "to": "2026-11-26",
    "completedCount": 36,
    "completedWithDueDate": 30,
    "onTimeCount": 26,
    "lateCount": 4,
    "onTimeRate": 87,
    "avgCompletionHours": 31.5,
    "currentStreakDays": 6,
    "longestStreakDays": 11,
    "completionRate": 58
  }
}
```

- `onTimeRate` = round(100 × onTime ÷ completedWithDueDate), or `null` when there are none.
- `avgCompletionHours` = mean(`completedAt − createdAt`) over tasks completed in range, or `null`.
- `longestStreakDays` is computed over the last 365 days.

---

## 14. Admin

All admin endpoints require `role = super_admin`. They return **account metadata and aggregate counts only**, never workspace content. Every mutation writes an audit entry. Current endpoints and migration instructions are in [backend/API.md](../backend/API.md) and [Tenant Architecture](TENANT-ARCHITECTURE.md).

### 14.1 `GET /admin/stats` — Platform statistics

**200 OK**

```json
{
  "success": true,
  "data": {
    "users": { "total": 10234, "activeAccounts": 10180, "suspended": 54, "admins": 2, "newLast7Days": 312, "newLast30Days": 1240, "activeLast7Days": 2410, "activeLast30Days": 5320 },
    "content": { "totalTasks": 2034112, "completedTasks": 1220450, "openTasks": 813662, "platformCompletionRate": 60, "tasksCreatedLast7Days": 48210, "totalProjects": 50211, "totalCategories": 80345 },
    "series": [ { "date": "2026-10-28", "registrations": 41, "tasksCreated": 6512 } ]
  }
}
```

`series` covers the last 30 days (UTC dates). The result is cached for 60 s.

### 14.2 `GET /admin/users` — List users

| Param | Type | Default | Description |
|---|---|---|---|
| `page`, `limit` | integer | 1, 20 | Pagination. |
| `q` | string 1–100 | — | Case-insensitive partial match on `name` or `email`. |
| `status` | `active` \| `suspended` | — | Filter. |
| `role` | `user` \| `super_admin` | — | Filter. |
| `sort` | csv | `-createdAt` | Allowed: `createdAt`, `name`, `email`, `lastActiveAt`, `lastLoginAt`. |

**200 OK:** paginated array of Admin User Summary (3.8).

### 14.3 `GET /admin/users/:userId` — User detail

**200 OK:** `{ "success": true, "data": { "...": "Admin User Detail (3.8)" } }`

**Errors:** `404 NOT_FOUND`.

### 14.4 `PATCH /admin/users/:userId/status` — Suspend or activate

| Aspect | Detail |
|---|---|
| Description | Suspension sets `status = suspended` and the suspension info, increments `tokenVersion`, revokes all sessions, and audits `admin.user_suspended`. Activation sets `status = active`, clears the suspension, and audits `admin.user_activated`. Setting the current status again is a no-op (idempotent, no audit). |

**Body**

```json
{ "status": "suspended", "reason": "Repeated spam content reported by abuse team." }
```

| Field | Rules |
|---|---|
| `status` | Required, `active` or `suspended`. |
| `reason` | Required when `status = suspended`, 10–500 chars. Not allowed otherwise. |

**200 OK:** Admin User Detail.

**Errors:** `404 NOT_FOUND`, `403 CANNOT_MODIFY_SELF`, `403 CANNOT_MODIFY_ADMIN`.

### 14.5 `GET /admin/settings` — Get platform settings

**200 OK:** `{ "success": true, "data": { "...": "Platform Settings (3.10)" } }`

### 14.6 `PATCH /admin/settings` — Update platform settings

**Body** (deep-partial, at least one field):

```json
{ "maintenance": { "enabled": true, "message": "Scheduled upgrade until 22:00 UTC." }, "announcement": { "enabled": false } }
```

| Field | Rules |
|---|---|
| `registrationEnabled` | boolean |
| `maintenance.enabled` / `.message` | boolean / ≤ 300 chars |
| `announcement.enabled` / `.message` / `.variant` | boolean / ≤ 300 chars / `info`, `warning` or `success`. `message` is required non-empty when enabling. |
| `limits.maxTasksPerUser` | integer 100–50,000 |
| `limits.maxProjectsPerUser` | integer 10–1,000 |
| `limits.maxCategoriesPerUser` | integer 10–500 |

Lowering a limit never deletes existing data. It only blocks new creation above the limit. The in-memory settings cache is invalidated on the handling instance. Other instances refresh within 60 s.

**200 OK:** Platform Settings. Audit `admin.settings_updated` with `metadata.changedKeys`.

**Errors:** standard only.

### 14.7 `GET /admin/activity` — Platform activity (audit log)

| Param | Type | Default | Description |
|---|---|---|---|
| `page`, `limit` | integer | 1, 20 | Pagination. |
| `action` | csv of audit actions | — | Filter (values in [DATABASE-DESIGN.md §4.7](DATABASE-DESIGN.md#47-audit_logs-supporting)). |
| `userId` | ObjectId | — | Matches `actor` **or** `targetUser`. |
| `from`, `to` | `YYYY-MM-DD` | — | Inclusive range on `createdAt` (admin's time zone). |

Sorted by `-createdAt`.

**200 OK:** paginated array of Audit Log Entry (3.9).

---

## 15. Endpoint-to-Collection Consistency

| API module | Collections read | Collections written |
|---|---|---|
| System | `platform_settings` | — |
| Auth | `users`, `sessions`, `platform_settings` | `users`, `sessions`, `audit_logs`, `notifications` (security) |
| Users | `users`, `sessions`, all owned collections (export) | `users`, `sessions`, `audit_logs`, `notifications`, all owned collections (account deletion) |
| Tasks | `tasks`, `categories`, `projects` (reference checks and summaries), `platform_settings` (limits) | `tasks`, `notifications` (cascade) |
| Categories | `categories`, `tasks` (counts), `platform_settings` | `categories`, `tasks` (unassign) |
| Projects | `projects`, `tasks` (progress), `platform_settings` | `projects`, `tasks` (unassign or delete), `notifications` (cascade) |
| Calendar | `tasks`, `projects`, `categories` (colour) | — |
| Notifications | `notifications` | `notifications` |
| Analytics | `tasks`, `categories`, `projects` | — |
| Admin | `users`, `tasks`/`projects`/`categories` (counts only), `sessions` (counts), `audit_logs`, `platform_settings`, `study_plans`/`study_sessions` (counts only), `ai_usage` | `users`, `sessions`, `audit_logs`, `platform_settings` |
| Study planner | `study_plans`, `study_topics`, `study_sessions`, `tasks` (links), `ai_usage` (quota), `platform_settings` (AI controls, task limit) | `study_plans`, `study_topics`, `study_sessions`, `tasks` (create, status, schedule, unlink or delete), `task_activities`, `notifications`, `ai_usage` |

---

## 16. AI Study Planner (Phase 06)

Feature guide, configuration and troubleshooting: [STUDY-PLANNER.md](STUDY-PLANNER.md). Every route requires authentication, passes the maintenance check, and resolves the tenant from the account (`tenantContext`). Resource IDs are always combined with that tenant; another tenant's IDs return `404 NOT_FOUND`. Bodies and queries are strict (unknown keys → `400 VALIDATION_ERROR`). Dates are local calendar dates `YYYY-MM-DD` in the user's time zone.

### 16.1 Resources

**Plan bundle** (detail and most mutations): `{ plan, progress, topics[], sessions[], days[], nextSessionId, today }`.

- `plan`: `id, title, courseName, status (draft|active|completed|archived), inputs { startDate, examDate, dailyMinutes, studyDays[0-6], knowledgeLevel, goal, customGoal, preferredTime, breakMinutes, courseDifficulty, instructions, completedTopics[], difficultTopics[] }, overview { summary, recommendations[] }, days[{date, goal}], ai { provider, model, generatedAt, generationCount }, generation { state (idle|running|failed), kind, startedAt, finishedAt, errorCode, errorMessage }, pendingAdjustment | null, completedAt, userModifiedAt, daysRemaining, createdAt, updatedAt`.
- `progress`: `totalSessions, completedSessions, inProgressSessions, pendingSessions, totalMinutes, completedMinutes, remainingMinutes, actualMinutes, percent, totalTopics, completedTopics` (minutes-weighted, derived from sessions).
- `topics[]`: `id, planId, name, description, difficulty, priority, order, alreadyKnown, manuallyCompleted, completedAt, status, progress, estimatedMinutes, completedMinutes, actualMinutes, sessionCount, completedSessionCount`.
- `sessions[]`: `id, planId, topicId, taskId, title, description, objectives[], activities[], date, order, durationMinutes, type (learning|practice|revision|quiz|mock_exam), priority (low|medium|high), status (pending|in_progress|completed), notes, actualMinutes, startedAt, completedAt, origin (ai|user), userEdited, aiOriginal {title, date, durationMinutes}`.
- `days[]`: `date, dayNumber, goal, topics[], totalMinutes, completedMinutes, sessionCount, completedCount`.
- `pendingAdjustment`: `id (uuid), request, inputsPatch, preserveEdits, createdAt, expiresAt, summary, changeSummary, recommendations[], days[], replaceSessionIds[], diff { keptCount, removedCount, removedMinutes, addedCount, addedMinutes, byDate[{date, beforeCount, beforeMinutes, afterCount, afterMinutes}] }`.

Tasks returned by the planner use the task representation plus `studyLink: { planId, sessionId, topicId } | null` (also present on every task from the task API).

### 16.2 Endpoints

| Method | Path | Request | Success |
|---|---|---|---|
| GET | `/study-plans/ai-status` | — | 200 `{ configured, enabled, provider, model, dailyLimit, usedToday }` |
| GET | `/study-plans/stats` | — | 200 statistics (see STUDY-PLANNER.md §3) |
| GET | `/study-plans` | `status?, page, limit ≤ 100` | 200 paginated summaries: plan fields (without `days`, `pendingAdjustment`) + `progress { percent, totalSessions, completedSessions, totalMinutes, completedMinutes, missedSessions, totalTopics, completedTopics }`, `nextSession`, `hasPendingAdjustment` |
| POST | `/study-plans` | `{ courseName, examDate, startDate?, topics[1–40]{name, description?}, dailyMinutes 15–720, studyDays[], knowledgeLevel, goal, customGoal? (required for custom), preferredTime?, breakMinutes?, courseDifficulty?, instructions? ≤ 1000, completedTopics?[], difficultTopics?[], title? }` | 202 bundle with `generation.state = running` |
| GET | `/study-plans/:planId` | — | 200 bundle |
| PATCH | `/study-plans/:planId` | any create field except `topics`, plus `status (active|archived)`, `summary`, `dayGoals[{date, goal}]` | 200 bundle + `warnings { sessionsAfterExam, examDateInPast }` |
| DELETE | `/study-plans/:planId` | `taskStrategy=keep|delete` (default keep) | 200 `{ id, deleted, taskStrategy, affectedTaskCount }` |
| POST | `/study-plans/:planId/regenerate` | `{ preserveEdits = true }` | 202 bundle |
| POST | `/study-plans/:planId/adjust` | `{ request 3–1000, examDate?, dailyMinutes?, studyDays?, preserveEdits = true }` | 202 bundle; the result appears as `plan.pendingAdjustment` |
| POST | `/study-plans/:planId/adjust/apply` | `{ proposalId }` | 200 bundle + `applied { addedCount, removedCount, sessionsAfterExam }` |
| DELETE | `/study-plans/:planId/adjust` | — | 200 bundle |
| POST | `/study-plans/:planId/topics` | `{ name, description?, difficulty?, priority? }` | 201 bundle |
| PATCH | `/study-plans/:planId/topics/:topicId` | `{ name?, description?, difficulty?, priority?, completed?, order? }` | 200 bundle |
| DELETE | `/study-plans/:planId/topics/:topicId` | — | 200 bundle (its sessions stay, without a topic) |
| POST | `/study-plans/:planId/sessions` | `{ title, date, durationMinutes 5–300, topicId?, description?, objectives?, activities?, type?, priority?, notes?, actualMinutes? }` | 201 bundle |
| PATCH | `/study-plans/:planId/sessions/:sessionId` | any session field above | 200 `{ session, task \| null }` |
| PATCH | `/study-plans/:planId/sessions/:sessionId/status` | `{ status, actualMinutes? }` | 200 `{ session, task \| null, planStatus }` |
| POST | `/study-plans/:planId/sessions/:sessionId/reschedule` | `{ date }` (start date ≤ date ≤ exam date) | 200 `{ session, task \| null }` |
| POST | `/study-plans/:planId/sessions/reorder` | `{ date, sessionIds }` (every session of that day once) | 200 bundle |
| POST | `/study-plans/:planId/sessions/reschedule-missed` | — | 200 bundle + `rescheduled { moved, overflow, unplaced }` |
| DELETE | `/study-plans/:planId/sessions/:sessionId` | — | 200 bundle (a linked task is kept and unlinked) |
| POST | `/study-plans/:planId/tasks` | `{ sessionIds? }` (default: all unfinished) | 200 `{ tasks[], createdCount, alreadyLinkedCount, links[{sessionId, taskId}] }` |
| POST | `/study-plans/:planId/sessions/:sessionId/task` | — | 201 `{ task, created: true, session }`, or 200 with `created: false` when already linked |
| GET | `/admin/ai-usage` | — | Super Admin only. 200 `{ provider, studyPlans, requests, byFeature, errorsByCode, trend, recentErrors }` (aggregates; no plan content) |

`PATCH /admin/settings` additionally accepts `ai: { enabled?, dailyRequestsPerUser? 1–1000 }`.

### 16.3 Errors

| Status | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Field errors, including past dates, exam not after start, plan longer than 120 days, no study day before the exam, duplicate topics, flags for unknown topics, session date outside the plan |
| 404 | `NOT_FOUND`, `ADJUSTMENT_NOT_FOUND` | Unknown or other-tenant resource; proposal already applied or discarded |
| 409 | `GENERATION_IN_PROGRESS`, `ADJUSTMENT_STALE`, `ADJUSTMENT_EXPIRED`, `PLAN_ARCHIVED`, `STUDY_PLAN_LIMIT_REACHED`, `TOPIC_LIMIT_REACHED`, `SESSION_LIMIT_REACHED`, `TASK_LIMIT_REACHED`, `DUPLICATE_NAME` | Conflicts and limits |
| 429 | `AI_RATE_LIMITED`, `AI_DAILY_LIMIT` | Hourly limiter or admin daily quota |
| 503 | `AI_NOT_CONFIGURED`, `AI_DISABLED` | No provider configured, or switched off by the admin |

Errors in background jobs do not fail the request that started them; they are reported in `plan.generation` (`errorCode` one of `AI_AUTH_FAILED`, `AI_BAD_REQUEST`, `AI_RATE_LIMITED`, `AI_QUOTA_EXCEEDED`, `AI_TIMEOUT`, `AI_UNAVAILABLE`, `AI_NETWORK_ERROR`, `AI_REFUSED`, `AI_OUTPUT_TRUNCATED`, `AI_INVALID_OUTPUT`, `NO_STUDY_DAYS`, `INTERNAL_ERROR`, with a user-safe `errorMessage`).
