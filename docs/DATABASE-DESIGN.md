# My Todo — Database Design

| Attribute | Value |
|---|---|
| Document | DATABASE-DESIGN.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Database | MongoDB Atlas, database name `my_todo` |
| ODM | Mongoose |
| Related | [API-SPECIFICATION.md](API-SPECIFICATION.md), [BACKEND-ARCHITECTURE.md](BACKEND-ARCHITECTURE.md), [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md) |

---

## 1. Overview and Conventions

### 1.1 Collections

| Collection | Model | Kind | Purpose |
|---|---|---|---|
| `users` | `User` | Core | Accounts, roles, status, profile, preferences. |
| `tasks` | `Task` | Core (owned) | Tasks with embedded subtasks. |
| `categories` | `Category` | Core (owned) | User-defined coloured categories. |
| `projects` | `Project` | Core (owned) | Projects with status and deadline. |
| `notifications` | `Notification` | Core (owned) | In-app notifications. |
| `sessions` | `Session` | Supporting (owned by user) | Refresh-token sessions (one per signed-in device). Needed for rotation, revocation and the "active sessions" feature. |
| `audit_logs` | `AuditLog` | Supporting (system) | Security and admin events for platform activity monitoring. |
| `platform_settings` | `PlatformSetting` | Supporting (singleton) | Admin-managed platform configuration. |

The five required collections (User, Task, Category, Project, Notification) are the core of the domain. The three supporting collections exist because the functional requirements need them: session management (FR-AUTH-12, FR-SET-08), platform activity monitoring (FR-ADM-10) and platform settings (FR-ADM-09).

### 1.2 Conventions

| Convention | Rule |
|---|---|
| Field naming | `camelCase`. Collection names are explicit `snake_case` plurals, set via the schema `collection` option. |
| Identifiers | MongoDB `ObjectId` `_id`. The API exposes it as `id` (string) via a `toJSON` transform that also removes `_id` and `__v`. |
| Timestamps | `timestamps: true` on all schemas: `createdAt` and `updatedAt` (UTC `Date`). `audit_logs` uses `createdAt` only. |
| Dates | Stored as BSON `Date` (UTC instants). Time-zone interpretation uses the owner's `timezone`. |
| Ownership field | `owner: ObjectId → users._id` on every personal collection (`tasks`, `categories`, `projects`, `notifications`). `sessions` uses `user`. Required and **immutable**. |
| Enums | Stored as lowercase snake_case strings (for example `in_progress`). The same values are used in the API. |
| Strings | Trimmed on write. Length limits enforced both in Zod (API boundary) and in Mongoose (`maxlength`) as defence in depth. |
| Hidden fields | Sensitive fields use `select: false` (for example `passwordHash`) and are only loaded explicitly. |
| Schema strictness | `strict: true` and `strictQuery: true`. |

---

## 2. Entity–Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ TASK : owns
    USER ||--o{ CATEGORY : owns
    USER ||--o{ PROJECT : owns
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ SESSION : "signs in with"
    USER |o--o{ AUDIT_LOG : "is actor or target of"
    USER |o--o{ PLATFORM_SETTING : "last updated"
    CATEGORY |o--o{ TASK : classifies
    PROJECT |o--o{ TASK : groups
    TASK ||--o{ SUBTASK : embeds
    TASK |o--o{ NOTIFICATION : "is subject of"
    PROJECT |o--o{ NOTIFICATION : "is subject of"

    USER {
        ObjectId _id PK
        String name
        String email UK "lowercase"
        String passwordHash "select false"
        String role "user or super_admin"
        String status "active or suspended"
        Object avatar
        String bio
        String jobTitle
        String timezone "IANA name"
        Object settings
        Number tokenVersion
        Number failedLoginAttempts
        Date lockUntil
        Date lastLoginAt
        Date lastActiveAt
        Date passwordChangedAt
        Object suspension
        Date createdAt
        Date updatedAt
    }
    TASK {
        ObjectId _id PK
        ObjectId owner FK
        String title
        String description
        String status
        String priority
        Number priorityRank
        Date dueDate
        Boolean allDay
        Date reminderAt
        Date completedAt
        ObjectId category FK
        ObjectId project FK
        Array tags
        Array subtasks
        Object notificationState
        Date createdAt
        Date updatedAt
    }
    SUBTASK {
        ObjectId _id PK
        String title
        Boolean isCompleted
        Date completedAt
        Number position
    }
    CATEGORY {
        ObjectId _id PK
        ObjectId owner FK
        String name
        String nameKey "unique per owner"
        String color
        String icon
        String description
        Date createdAt
        Date updatedAt
    }
    PROJECT {
        ObjectId _id PK
        ObjectId owner FK
        String name
        String nameKey "unique per owner"
        String description
        String color
        String status
        Date startDate
        Date deadline
        Date completedAt
        Object notificationState
        Date createdAt
        Date updatedAt
    }
    NOTIFICATION {
        ObjectId _id PK
        ObjectId owner FK
        String type
        String title
        String message
        String resourceType "task or project"
        ObjectId resourceId FK
        Boolean isRead
        Date readAt
        String dedupeKey
        Date expiresAt "TTL"
        Date createdAt
    }
    SESSION {
        ObjectId _id PK
        ObjectId user FK
        String tokenHash UK
        String previousTokenHash
        Date rotatedAt
        Boolean rememberMe
        String userAgent
        String ip
        Date lastUsedAt
        Date expiresAt "TTL"
        Date revokedAt
        String revokedReason
    }
    AUDIT_LOG {
        ObjectId _id PK
        ObjectId actor FK
        ObjectId targetUser FK
        String action
        String ip
        String userAgent
        Object metadata
        Date createdAt "TTL 180 days"
    }
    PLATFORM_SETTING {
        ObjectId _id PK
        String key UK "global"
        Boolean registrationEnabled
        Object maintenance
        Object announcement
        Object limits
        ObjectId updatedBy FK
        Date updatedAt
    }
```

---

## 3. Embedding vs Referencing Decisions

| Relationship | Choice | Rationale |
|---|---|---|
| Task → Subtasks | **Embedded array** (max 50) | Subtasks are always read and written with their task, have no independent lifecycle, and are bounded. Atomic updates via positional operators. |
| Task → Tags | **Embedded string array** (max 20) | Small, bounded, filtered with a multikey index. A separate tag collection would add joins with no benefit. |
| Task → Category | **Reference** (`ObjectId`, nullable) | Categories are shared by many tasks and renamed or recoloured independently. |
| Task → Project | **Reference** (`ObjectId`, nullable) | Same reasoning. Progress is aggregated from tasks. |
| User → Settings | **Embedded object** | Always loaded with the user, 1:1, small. |
| User → Tasks, Projects, Categories, Notifications, Sessions | **Reference from child** (`owner`/`user`) | Unbounded one-to-many. Parent never stores child arrays. |
| Notification → Task/Project | **Polymorphic reference** (`resourceType`, `resourceId`) | One notification collection for several subject types. |

---

## 4. Collection Specifications

Legend: **Req** = required by the schema. Validation listed here is enforced by Mongoose. The same, and sometimes stricter, rules are enforced by Zod at the API boundary (see [API-SPECIFICATION.md](API-SPECIFICATION.md)).

### 4.1 `users`

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `name` | String | ✔ | — | Trimmed, 2–60 chars. |
| `email` | String | ✔ | — | Trimmed, lowercased, ≤ 254 chars, valid email format. **Unique**. |
| `passwordHash` | String | ✔ | — | bcrypt hash (60 chars). `select: false`. Never serialised. |
| `role` | String | ✔ | `"user"` | Enum `user`, `super_admin`. Never settable through public endpoints; a partial unique index allows at most one Super Admin. |
| `status` | String | ✔ | `"active"` | Enum `active`, `suspended`. New accounts are always `active` (no approval). |
| `avatar` | Object \| null | — | `null` | `{ url: String (https URL ≤ 2048), storageKey: String ≤ 256 }`. `storageKey` is used to delete the old file on replace. |
| `bio` | String | — | `""` | ≤ 280 chars. |
| `jobTitle` | String | — | `""` | ≤ 100 chars. |
| `timezone` | String | ✔ | `"UTC"` | Valid IANA time-zone identifier (validated with `Intl.DateTimeFormat`). Set from the browser at registration. |
| `settings.theme` | String | ✔ | `"system"` | Enum `light`, `dark`, `system`. |
| `settings.accentColor` | String | ✔ | `"indigo"` | Enum `indigo`, `blue`, `emerald`, `rose`, `amber`, `violet`. |
| `settings.weekStartsOn` | Number | ✔ | `1` | Enum `0` (Sunday), `1` (Monday). |
| `settings.timeFormat` | String | ✔ | `"24h"` | Enum `12h`, `24h`. |
| `settings.dateFormat` | String | ✔ | `"medium"` | Enum `medium` (Nov 26, 2026), `dmy` (26/11/2026), `mdy` (11/26/2026), `iso` (2026-11-26). Added in Phase 02 (Settings → Preferences). |
| `settings.notifications.dueSoon` | Boolean | ✔ | `true` | Enables `task_due_soon`. |
| `settings.notifications.overdue` | Boolean | ✔ | `true` | Enables `task_overdue`. |
| `settings.notifications.reminders` | Boolean | ✔ | `true` | Enables `task_reminder`. |
| `settings.notifications.projectDeadlines` | Boolean | ✔ | `true` | Enables `project_due_soon`. |
| `settings.notifications.dueSoonLeadHours` | Number | ✔ | `24` | Enum `1, 3, 6, 12, 24, 48`. Also used for project deadlines. |
| `tokenVersion` | Number | ✔ | `0` | Integer ≥ 0. Incremented on logout-all, password change or reset, and suspension. Embedded in JWT as `tv`. |
| `failedLoginAttempts` | Number | ✔ | `0` | Consecutive failures. Reset on success. |
| `lockUntil` | Date \| null | — | `null` | Login refused while `lockUntil > now`. |
| `lastLoginAt` | Date \| null | — | `null` | Set on successful login or registration. |
| `lastActiveAt` | Date \| null | — | `null` | Updated by `authenticate` at most once per 5 minutes per user (write throttling). |
| `passwordChangedAt` | Date | ✔ | creation time | Informational, and shown in security settings. |
| `passwordResetTokenHash` | String \| null | — | `null` | SHA-256 hex of the reset token. `select: false`. |
| `passwordResetExpiresAt` | Date \| null | — | `null` | 30 minutes after issue. `select: false`. |
| `suspension` | Object \| null | — | `null` | `{ reason: String 10–500, suspendedAt: Date, suspendedBy: ObjectId → users }`. Cleared on activation. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Indexes**

| Name | Keys | Options | Purpose |
|---|---|---|---|
| `email_unique` | `{ email: 1 }` | unique | Login lookup, uniqueness. |
| `role_status` | `{ role: 1, status: 1 }` | — | Admin counts and filters. |
| `created_desc` | `{ createdAt: -1 }` | — | Admin list default sort, registration statistics. |
| `last_active_desc` | `{ lastActiveAt: -1 }` | — | Recently-active statistics and sort. |
| `reset_token` | `{ passwordResetTokenHash: 1 }` | partial: `passwordResetTokenHash` is a string | Reset-token lookup. |

**Ownership rules:** a user document can be read or modified only by its owner through `/users/me` endpoints (restricted field set), or by admins through `/admin/users` (metadata and `status` only). `role`, `status`, `tokenVersion`, lockout and reset fields are never writable from request bodies.

---

### 4.2 `tasks`

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `owner` | ObjectId → `users` | ✔ | from auth | **Immutable.** Set by the service from `req.user.id`. |
| `title` | String | ✔ | — | Trimmed, 1–200 chars. |
| `description` | String | — | `""` | ≤ 5,000 chars. Plain text. |
| `status` | String | ✔ | `"todo"` | Enum `todo`, `in_progress`, `completed`. |
| `priority` | String | ✔ | `"medium"` | Enum `low`, `medium`, `high`, `urgent`. |
| `priorityRank` | Number | ✔ | derived | `low` 1, `medium` 2, `high` 3, `urgent` 4. Set by a model hook on validate and on update. Used for sorting. Not exposed by the API. |
| `dueDate` | Date \| null | — | `null` | UTC instant. For all-day tasks, 23:59:59.999 local time of the chosen day. |
| `allDay` | Boolean | ✔ | `false` | Forced to `false` when `dueDate` is `null`. |
| `reminderAt` | Date \| null | — | `null` | Must be in the future when set. Must be ≤ `dueDate` when both exist. |
| `completedAt` | Date \| null | — | `null` | Set iff `status = completed` (BR-06). |
| `category` | ObjectId → `categories` \| null | — | `null` | Must reference a category with the same `owner` (service check). |
| `project` | ObjectId → `projects` \| null | — | `null` | Must reference a non-archived project with the same `owner` (service check). |
| `tags` | [String] | — | `[]` | ≤ 20 items. Each 1–30 chars, lowercase, pattern `^[a-z0-9][a-z0-9 _-]*$`, unique within the task. |
| `subtasks` | [Subtask] | — | `[]` | ≤ 50 items (see below). |
| `notificationState.notifiedDueSoonAt` | Date \| null | — | `null` | Set when the scheduler processed the due-soon trigger for the current `dueDate`. Reset when `dueDate` changes or the task is reopened. |
| `notificationState.notifiedOverdueAt` | Date \| null | — | `null` | Same pattern for the overdue trigger. |
| `notificationState.notifiedReminderAt` | Date \| null | — | `null` | Same pattern for `reminderAt`. Reset when `reminderAt` changes or the task is reopened. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Embedded `Subtask`**

| Field | Type | Req | Default | Validation |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | Exposed as `id`. |
| `title` | String | ✔ | — | Trimmed, 1–200 chars. |
| `isCompleted` | Boolean | ✔ | `false` | — |
| `completedAt` | Date \| null | — | `null` | Set iff `isCompleted`. |
| `position` | Number | ✔ | append index | Integer ≥ 0. Contiguous after every reorder. |

**Indexes**

| Name | Keys | Options | Purpose |
|---|---|---|---|
| `owner_status_due` | `{ owner: 1, status: 1, dueDate: 1 }` | — | Status filters, today, overdue, upcoming, calendar range, dashboard counters. |
| `owner_created` | `{ owner: 1, createdAt: -1 }` | — | Default list sort, analytics "created" series. |
| `owner_completed` | `{ owner: 1, completedAt: -1 }` | — | Completed view, analytics "completed" series and streaks. |
| `owner_project_status` | `{ owner: 1, project: 1, status: 1 }` | — | Project task lists and progress aggregation. |
| `owner_category` | `{ owner: 1, category: 1 }` | — | Category filter and task counts. |
| `owner_priority_due` | `{ owner: 1, priorityRank: -1, dueDate: 1 }` | — | Priority sort. |
| `owner_tags` | `{ owner: 1, tags: 1 }` | multikey | Tag filter and tag autocomplete aggregation. |
| `sched_status_due` | `{ status: 1, dueDate: 1 }` | — | Scheduler: cross-user due-soon and overdue scans. |
| `sched_reminder` | `{ reminderAt: 1 }` | partial: `reminderAt` is a date | Scheduler: reminder scan. |

**Ownership rules:** every read, update and delete filters by `{ _id, owner }`. Lists filter by `{ owner, … }`. `owner` is not part of any request schema, so it cannot be injected. Category and project references are verified against the same owner before writing.

---

### 4.3 `categories`

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `owner` | ObjectId → `users` | ✔ | from auth | **Immutable.** |
| `name` | String | ✔ | — | Trimmed, 1–50 chars. Displayed as entered. |
| `nameKey` | String | ✔ | derived | `name` lowercased with internal whitespace collapsed. Used for case-insensitive uniqueness. Not exposed. |
| `color` | String | ✔ | `"#6366F1"` | Pattern `^#[0-9A-Fa-f]{6}$`. Stored uppercase. |
| `icon` | String | — | `"tag"` | Enum of allowlisted Lucide icon names (e.g. `tag`, `briefcase`, `home`, `heart`, `book`, `dumbbell`, `shopping-cart`, `plane`, `code`, `music`, `wallet`, `star`). |
| `description` | String | — | `""` | ≤ 200 chars. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Indexes**

| Name | Keys | Options | Purpose |
|---|---|---|---|
| `owner_namekey_unique` | `{ owner: 1, nameKey: 1 }` | unique | Per-user unique names, sorted listing. |
| `owner_created` | `{ owner: 1, createdAt: -1 }` | — | Sort by creation. |

**Ownership rules:** same as tasks. Names are unique **per owner** only, so two users may both have "Work".

---

### 4.4 `projects`

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `owner` | ObjectId → `users` | ✔ | from auth | **Immutable.** |
| `name` | String | ✔ | — | Trimmed, 1–100 chars. |
| `nameKey` | String | ✔ | derived | Lowercased and whitespace-collapsed `name`. Not exposed. |
| `description` | String | — | `""` | ≤ 2,000 chars. Plain text. |
| `color` | String | ✔ | `"#0EA5E9"` | Pattern `^#[0-9A-Fa-f]{6}$`. |
| `status` | String | ✔ | `"active"` | Enum `planning`, `active`, `on_hold`, `completed`, `archived`. |
| `startDate` | Date \| null | — | `null` | — |
| `deadline` | Date \| null | — | `null` | Must be ≥ `startDate` when both exist. Stored as end of local day (projects use date-only deadlines). |
| `completedAt` | Date \| null | — | `null` | Set when status becomes `completed`. Cleared when it leaves `completed`. |
| `notificationState.notifiedDeadlineSoonAt` | Date \| null | — | `null` | Reset when `deadline` changes or the project leaves `completed`/`archived`. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Indexes**

| Name | Keys | Options | Purpose |
|---|---|---|---|
| `owner_namekey_unique` | `{ owner: 1, nameKey: 1 }` | unique | Uniqueness, name sort. |
| `owner_status_deadline` | `{ owner: 1, status: 1, deadline: 1 }` | — | Status filters, deadline sort, calendar, upcoming deadlines. |
| `owner_created` | `{ owner: 1, createdAt: -1 }` | — | Default sort. |
| `sched_status_deadline` | `{ status: 1, deadline: 1 }` | — | Scheduler: deadline-soon scan. |

**Ownership rules:** same as tasks. Progress is never stored. It is aggregated from `tasks` (§7).

---

### 4.5 `notifications`

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `owner` | ObjectId → `users` | ✔ | — | **Immutable.** Recipient. |
| `type` | String | ✔ | — | Enum `task_due_soon`, `task_overdue`, `task_reminder`, `project_due_soon`, `account_security`, `system`. |
| `title` | String | ✔ | — | ≤ 120 chars. Generated server-side. |
| `message` | String | ✔ | — | ≤ 500 chars. Generated server-side (may quote a task title, which is the owner's own data). |
| `resourceType` | String \| null | — | `null` | Enum `task`, `project`, or `null`. |
| `resourceId` | ObjectId \| null | — | `null` | Required when `resourceType` is set. Points to a document with the same `owner`. |
| `isRead` | Boolean | ✔ | `false` | — |
| `readAt` | Date \| null | — | `null` | Set iff `isRead`. |
| `dedupeKey` | String \| null | — | `null` | For scheduler notifications: `<type>:<resourceId>:<triggerEpochMs>`. Prevents duplicates. |
| `expiresAt` | Date | ✔ | `createdAt + 90 days` | TTL. |
| `createdAt` | Date | ✔ | auto | — |

**Indexes**

| Name | Keys | Options | Purpose |
|---|---|---|---|
| `owner_read_created` | `{ owner: 1, isRead: 1, createdAt: -1 }` | — | Unread count, filtered list. |
| `owner_created` | `{ owner: 1, createdAt: -1 }` | — | Notification centre list. |
| `owner_dedupe_unique` | `{ owner: 1, dedupeKey: 1 }` | unique, partial: `dedupeKey` is a string | Idempotent scheduler writes. |
| `owner_resource` | `{ owner: 1, resourceId: 1 }` | — | Cascade delete when a task or project is deleted. |
| `ttl_expires` | `{ expiresAt: 1 }` | `expireAfterSeconds: 0` | 90-day retention. |

**Ownership rules:** users can only list, mark or delete notifications where `owner` is themselves. Notifications are created only by the server (scheduler and security events). There is no public create endpoint.

---

### 4.6 `sessions` (supporting)

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | Embedded in the access JWT as `sid`. |
| `user` | ObjectId → `users` | ✔ | — | **Immutable.** |
| `tokenHash` | String | ✔ | — | SHA-256 hex of the current refresh token. **Unique.** |
| `previousTokenHash` | String \| null | — | `null` | Hash of the immediately preceding token, for the grace window and reuse detection. |
| `rotatedAt` | Date \| null | — | `null` | Time of the last rotation. Starts the 10-second grace window. |
| `rememberMe` | Boolean | ✔ | `false` | Determines lifetime: 30 days if true, else 7 days. |
| `userAgent` | String | — | `""` | Truncated to 512 chars. |
| `ip` | String | — | `""` | Client IP at creation and last use. Shown masked to the user. |
| `lastUsedAt` | Date | ✔ | now | Updated on refresh. |
| `expiresAt` | Date | ✔ | now + lifetime | Absolute expiry. Not extended by rotation (no indefinite sessions). |
| `revokedAt` | Date \| null | — | `null` | Set when revoked. A revoked session cannot refresh. |
| `revokedReason` | String \| null | — | `null` | Enum `logout`, `logout_all`, `password_change`, `password_reset`, `suspended`, `reuse_detected`, `user_revoked`, `account_deleted`. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Indexes:** `{ tokenHash: 1 }` unique. `{ previousTokenHash: 1 }` partial (string). `{ user: 1, revokedAt: 1, expiresAt: -1 }` for listing active sessions and bulk revocation. `{ expiresAt: 1 }` TTL `expireAfterSeconds: 0`.

**Ownership rules:** users see and revoke only sessions where `user` is themselves. Admins see only counts.

---

### 4.7 `audit_logs` (supporting)

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `_id` | ObjectId | ✔ | auto | — |
| `actor` | ObjectId → `users` \| null | — | `null` | Who performed the action (`null` for anonymous events such as a failed login on an unknown email). |
| `targetUser` | ObjectId → `users` \| null | — | `null` | Affected account. |
| `action` | String | ✔ | — | Enum: `auth.register`, `auth.login`, `auth.login_failed`, `auth.logout`, `auth.logout_all`, `auth.lockout`, `auth.password_reset_requested`, `auth.password_reset_completed`, `auth.refresh_reuse_detected`, `user.password_changed`, `user.account_deleted`, `admin.user_suspended`, `admin.user_activated`, `admin.settings_updated`. |
| `ip` | String | — | `""` | Client IP. Displayed masked in the admin UI. |
| `userAgent` | String | — | `""` | ≤ 512 chars. |
| `metadata` | Object | — | `{}` | Small, non-sensitive context (e.g. `{ reason }` for suspension, `{ changedKeys }` for settings). **Never** contains passwords, tokens or workspace content. |
| `createdAt` | Date | ✔ | auto | — |

**Indexes:** `{ createdAt: 1 }` TTL `expireAfterSeconds: 15552000` (180 days), which also serves time-range queries. `{ action: 1, createdAt: -1 }`. `{ actor: 1, createdAt: -1 }`. `{ targetUser: 1, createdAt: -1 }`.

**Ownership rules:** write-only from services (append-only). Readable only through admin endpoints. Not editable or deletable through the API.

---

### 4.8 `platform_settings` (supporting)

Single document with `key = "global"`, created on first boot if missing.

| Field | Type | Req | Default | Validation / notes |
|---|---|:---:|---|---|
| `key` | String | ✔ | `"global"` | **Unique.** Only value allowed: `global`. |
| `registrationEnabled` | Boolean | ✔ | `true` | Emergency abuse control only (BR-16). |
| `maintenance.enabled` | Boolean | ✔ | `false` | — |
| `maintenance.message` | String | — | `""` | ≤ 300 chars. |
| `announcement.enabled` | Boolean | ✔ | `false` | — |
| `announcement.message` | String | — | `""` | ≤ 300 chars. Plain text. |
| `announcement.variant` | String | ✔ | `"info"` | Enum `info`, `warning`, `success`. |
| `limits.maxTasksPerUser` | Number | ✔ | `10000` | Integer 100–50,000. |
| `limits.maxProjectsPerUser` | Number | ✔ | `200` | Integer 10–1,000. |
| `limits.maxCategoriesPerUser` | Number | ✔ | `100` | Integer 10–500. |
| `ai.enabled` | Boolean | ✔ | `true` | Phase 06: AI Study Planner generation on/off for all users. |
| `ai.dailyRequestsPerUser` | Number | ✔ | `30` | Phase 06: integer 1–1,000; AI requests per user per rolling 24 hours. |
| `updatedBy` | ObjectId → `users` \| null | — | `null` | Last admin editor. |
| `createdAt` / `updatedAt` | Date | ✔ | auto | — |

**Indexes:** `{ key: 1 }` unique.

---

### 4.9 `study_plans` (Phase 06)

One AI Study Planner plan. Every study collection has `owner` (creator, ObjectId → `users`) and an immutable, required `tenantId` (ObjectId → `tenants`); the ownership guard requires `tenantId` on every query and aggregate.

| Field | Type | Notes |
|---|---|---|
| `title`, `courseName` | String | 1–160 / 1–120 chars |
| `status` | String | `draft` (never generated), `active`, `completed` (all sessions done; set automatically), `archived` |
| `inputs` | Object | `startDate`, `examDate` (date keys), `dailyMinutes` 15–720, `studyDays` [0–6], `knowledgeLevel`, `goal`, `customGoal`, `preferredTime`, `breakMinutes`, `courseDifficulty`, `instructions` ≤ 1,000, `completedTopics[]`, `difficultTopics[]` |
| `overview` | Object | `summary` ≤ 2,000, `recommendations[]` |
| `days[]` | Array | `{ date, goal }` for dates that have sessions |
| `ai` | Object | `provider`, `model`, `generatedAt`, `generationCount` |
| `generation` | Object | Background job: `state` (`idle`, `running`, `failed`), `kind`, `startedAt`, `finishedAt`, `errorCode`, `errorMessage`. Claimed atomically: one job per plan. |
| `pendingAdjustment` | Mixed \| null | Server-held AI adjustment preview (API §16.1); the client can only apply or discard it |
| `completedAt`, `userModifiedAt` | Date | — |
| `notificationState.completedNotifiedAt` | Date | One-time completion notification |

**Indexes:** `{ tenantId, status, inputs.examDate }`, `{ tenantId, createdAt: -1 }`, `{ status, inputs.examDate }` (scheduler).

### 4.10 `study_topics` (Phase 06)

| Field | Type | Notes |
|---|---|---|
| `plan` | ObjectId → `study_plans` | Immutable |
| `name`, `nameKey` | String | ≤ 120; `nameKey` is the lowercased, space-collapsed name |
| `description` | String | ≤ 600 |
| `difficulty`, `priority` | String | `easy/medium/hard`, `low/medium/high` |
| `order` | Number | Learning order |
| `alreadyKnown` | Boolean | From `inputs.completedTopics` |
| `manuallyCompleted`, `completedAt` | Boolean, Date | Manual completion; status and progress are otherwise derived from sessions on read |

**Indexes:** `{ tenantId, plan, nameKey }` unique, `{ tenantId, plan, order }`.

### 4.11 `study_sessions` (Phase 06)

| Field | Type | Notes |
|---|---|---|
| `plan`, `topic` | ObjectId | `topic` is nullable (mixed revision, mock exam) |
| `title`, `description`, `objectives[]`, `activities[]` | String | ≤ 200 / 1,000 / 8 × 300 / 8 × 300 |
| `date`, `order` | String (date key), Number | Position in the daily schedule |
| `durationMinutes` | Number | 5–300 |
| `type` | String | `learning`, `practice`, `revision`, `quiz`, `mock_exam` |
| `priority` | String | `low`, `medium`, `high` |
| `status`, `startedAt`, `completedAt` | String, Date | `pending`, `in_progress`, `completed`; `completedAt` is set only when completed |
| `notes`, `actualMinutes` | String ≤ 4,000, Number \| null | Personal notes; time actually spent |
| `origin`, `userEdited`, `aiOriginal` | String, Boolean, Object | Separates AI output from user changes; `aiOriginal { title, date, durationMinutes }` |
| `task` | ObjectId → `tasks` \| null | Linked My Todo task |

**Indexes:** `{ tenantId, plan, date, order }`, `{ tenantId, status, date }`, `{ tenantId, completedAt: -1 }`, `{ tenantId, task }` (partial), `{ status, date }` (scheduler).

### 4.12 `ai_usage` (Phase 06)

Operational log of AI requests: `owner`, `tenantId`, `feature` (`study_plan_create`, `study_plan_regenerate`, `study_plan_adjust`), `provider`, `model`, `status` (`success`, `error`), `errorCode`, `attempts`, `inputTokens`, `outputTokens`, `latencyMs`, `createdAt`. It stores no prompt or response content. Used for the per-user daily quota and for admin aggregates.

**Indexes:** `{ tenantId, createdAt: -1 }`, `{ createdAt: -1, status }`, TTL on `createdAt` (400 days).

### 4.13 Phase 06 changes to existing collections

- `tasks.studyLink { plan, session, topic }` (ObjectIds, default null), set only by the study planner. A **unique partial index** `{ tenantId, studyLink.session }` prevents duplicate tasks for one session; `{ tenantId, studyLink.plan }` (partial) supports plan deletion.
- `notifications.type` adds `study_session`, `study_overdue`, `exam_soon`, `study_plan_completed`; `resourceType` adds `study_plan`.
- `platform_settings.ai` (§4.8).
- Account deletion (self-service and admin) removes the study collections and `ai_usage`; data export includes plans, topics and sessions.

---

## 5. Multi-User Data Isolation

Isolation is enforced **by the backend in four independent layers**. Any one layer catches a mistake made in another.

```mermaid
flowchart TD
    req["Incoming request"] --> auth["Layer 1: authenticate middleware<br/>identity comes only from the verified JWT<br/>req.user.id"]
    auth --> val["Layer 2: Zod validation<br/>owner never accepted from body or query<br/>unknown keys rejected"]
    val --> svc["Layer 3: service scoping<br/>every query built as _id plus owner equals req.user.id<br/>references checked for the same owner"]
    svc --> guard{"Layer 4: ownership-guard plugin<br/>does the query filter contain owner?"}
    guard -->|yes| db[("MongoDB")]
    guard -->|"no, and no explicit system bypass"| err["Throw OwnershipGuardError<br/>500 and alert in logs"]
    db --> res{"Document found?"}
    res -->|yes| ok["200 or 204"]
    res -->|"no: missing or owned by another user"| nf["404 NOT_FOUND<br/>existence not revealed"]
```

### 5.1 Rules per Requirement

| Requirement | Enforcement |
|---|---|
| Users can only access their own **tasks** | All task service functions take `userId` as the first argument. Reads use `findOne({ _id: taskId, owner: userId })`. Lists use `{ owner: userId, …filters }`. Search, calendar and analytics pipelines begin with `$match: { owner: userId }`. |
| Users can only access their own **categories** | Same pattern. Category lists and task counts are scoped by `owner`. |
| Users can only access their own **projects** | Same pattern. Progress aggregation matches `{ owner: userId, project: projectId }`. |
| Users can only access their own **notifications** | All reads and writes filter `{ owner: userId }`. Bulk operations (mark-all-read, clear) use `updateMany` / `deleteMany` with `owner` in the filter. |
| Users cannot modify or delete others' resources | `findOneAndUpdate({ _id, owner }, …)` and `findOneAndDelete({ _id, owner })`. A `null` result maps to `404`. There is no separate "find then check owner" step, which avoids time-of-check/time-of-use gaps. |
| Cross-resource references | Before writing `task.category` or `task.project`, the service verifies `Category.exists({ _id, owner: userId })` and `Project.exists({ _id, owner: userId, status: { $ne: "archived" } })`. If not, it returns `422 INVALID_REFERENCE` (the same response for "missing" and "not yours"). |
| Ownership immutability | `owner` is declared `immutable: true` in the schema. Update payloads are built from Zod-parsed fields only. |

### 5.2 Ownership-Guard Plugin

Applied to `Task`, `Category`, `Project` and `Notification` (and `Session` with the field `user`):

- It registers `pre` hooks for `find`, `findOne`, `findOneAndUpdate`, `findOneAndDelete`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, `countDocuments`, `distinct` and `aggregate`.
- For query hooks, it throws `OwnershipGuardError` if `this.getFilter()` has no `owner` (or `user`) condition.
- For `aggregate`, it requires the **first** pipeline stage to be a `$match` containing `owner`.
- A bypass is only possible by passing the query option `{ ownershipGuard: "bypass:<reason>" }`. It is used by exactly three callers, each audited in code review:
  - the scheduler (cross-user due scans),
  - admin aggregate statistics (counts only),
  - account deletion (deletes by `owner` anyway, but runs inside a transaction helper).
- `Model.findById()` therefore fails on tenant-owned models by design, forcing an explicit tenant-scoped query or an audited system bypass.

### 5.3 Verification

A **cross-tenant integration suite** creates users A and B, populates A's workspace, then calls every owned-resource endpoint as B with A's IDs. It asserts:

- `404` on every get, update, delete and action endpoint,
- that lists, search, calendar, analytics and exports never contain A's IDs,
- that assigning A's category or project to B's task returns `422`,
- that payloads containing an `owner` key are rejected with `400`.

---

## 6. Referential Integrity and Cascade Rules

MongoDB does not enforce foreign keys, so integrity rules are implemented in services. Multi-document rules run in transactions.

| Event | Effect | Transaction |
|---|---|:---:|
| Category deleted | `tasks.updateMany({ owner, category: id }, { $set: { category: null } })`, then delete the category. | ✔ |
| Project deleted, strategy `unassign` (default) | `tasks.updateMany({ owner, project: id }, { $set: { project: null } })`, delete the project's notifications, delete the project. | ✔ |
| Project deleted, strategy `delete` | Delete the notifications of affected tasks and of the project, `tasks.deleteMany({ owner, project: id })`, delete the project. | ✔ |
| Task deleted | Delete the task, `notifications.deleteMany({ owner, resourceId: taskId })`. | ✔ |
| Task due date changed or task reopened | Reset the relevant `notificationState` fields so triggers re-arm. | — (single document) |
| Account deleted | Delete all of the user's tasks, categories, projects, notifications and sessions, delete the avatar file (after commit), delete the user, write an `user.account_deleted` audit entry with the opaque ID. | ✔ |
| User suspended | Set status and suspension info, increment `tokenVersion`, revoke all sessions (`revokedReason: "suspended"`), write an audit entry. | ✔ |
| Password changed or reset | Update the hash, increment `tokenVersion`, revoke other sessions (change) or all sessions (reset), clear reset fields, create an `account_security` notification, write an audit entry. | ✔ |

---

## 7. Derived Data

| Value | Definition | Computed by |
|---|---|---|
| `isOverdue` (task) | `status ≠ completed AND dueDate ≠ null AND dueDate < now` | Service at serialisation time. `$expr` in aggregations. |
| `subtaskProgress` | `{ completed: count(isCompleted), total: subtasks.length }` | Serialisation. |
| `isOverdue` (project) | `status ∉ {completed, archived} AND deadline < now` | Serialisation. |
| `progress` (project) | `{ totalTasks, completedTasks, percent = round(100 × completed / total) or 0 }` | Aggregation on `tasks` with `{ owner, project }`, using `owner_project_status`. For lists, one `$group` by project for all projects on the page. |
| Category `taskCount`, `openTaskCount` | Counts per category | One `$group` on `tasks` by `category` with `owner` match. |
| Dashboard counters | Total, by status, overdue, due today | One `$facet` aggregation per request. |
| Streaks | Consecutive local days with ≥ 1 completion, ending today or yesterday | Aggregation on `completedAt` (last 365 days) with `$dateToString` in the user's time zone, then linear scan. |

---

## 8. Transactions

- Atlas clusters (including M0) are replica sets, so multi-document transactions are available. Local development must also use a replica set (Atlas dev cluster, or a single-node replica set via `mongod --replSet`).
- Transactions are wrapped in `session.withTransaction()`, which retries transient errors.
- Transactions are used only for the operations listed in §6. Ordinary single-document writes stay outside transactions for performance.
- Side effects outside the database (sending email, deleting the avatar file) run **after** commit.

---

## 9. Data Lifecycle and Retention

| Data | Retention | Mechanism |
|---|---|---|
| User account and workspace data | Until the user deletes the account | Hard delete (§6) |
| Notifications | 90 days | TTL on `expiresAt` |
| Sessions | Until `expiresAt` (7 or 30 days from login). Revoked sessions are kept until expiry for reuse detection. | TTL on `expiresAt` |
| Password-reset token | 30 minutes, single use | Expiry check plus clearing on use |
| Audit logs | 180 days | TTL on `createdAt` |
| Platform settings | Permanent (singleton) | — |
| Backups | ≥ 7 days (Atlas Cloud Backup policy) | Atlas |

---

## 10. Index Summary

| Collection | Index count (incl. `_id`) | Write impact |
|---|:---:|---|
| `users` | 6 | Low (rare writes; `lastActiveAt` throttled to 1 write / 5 min / user) |
| `tasks` | 10 | Moderate. Reviewed with Atlas Performance Advisor after launch; unused indexes are dropped. |
| `categories` | 3 | Low |
| `projects` | 5 | Low |
| `notifications` | 6 | Moderate (scheduler upserts) |
| `sessions` | 5 | Low |
| `audit_logs` | 5 | Low to moderate |
| `platform_settings` | 2 | Negligible |
| `study_plans` | 4 | Low |
| `study_topics` | 3 | Low |
| `study_sessions` | 6 | Low to moderate (status updates) |
| `ai_usage` | 4 | Low (one insert per AI request; TTL) |

---

## 11. Capacity Estimates (Year 1)

| Collection | Documents | Avg. size | Data |
|---|---|---|---|
| `users` | 10,000 | 1 KB | 10 MB |
| `tasks` | 2,000,000 | 1 KB (with subtasks and tags) | ~2 GB |
| `categories` | 80,000 | 0.3 KB | 24 MB |
| `projects` | 50,000 | 0.6 KB | 30 MB |
| `notifications` (90-day window) | ~1,500,000 | 0.5 KB | ~750 MB |
| `sessions` | ~20,000 | 0.5 KB | 10 MB |
| `audit_logs` (180-day window) | ~1,000,000 | 0.4 KB | ~400 MB |
| **Total data** | | | **≈ 3.2 GB**, plus ≈ 1.2 GB indexes |

Conclusion: production needs a dedicated Atlas tier (M10 provides 10 GB storage by default). M0 (512 MB) is only suitable for development and early beta.

---

## 12. Seeding and Migrations

| Item | Approach |
|---|---|
| Admin seed | `backend/scripts/seed-admin.js` reads `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME` and `SEED_SUPER_ADMIN_PASSWORD` from the environment. It creates or promotes the selected account to `role: super_admin`, `status: active`, refuses a second Super Admin, and never prints the password. |
| Platform settings | Created with defaults on first boot if missing. |
| Index sync | `backend/scripts/sync-indexes.js` calls `Model.syncIndexes()` for every model. It runs in the Render build/deploy step for production. |
| Development seed | `backend/scripts/seed-dev.js` creates demo users and realistic tasks. It refuses to run when `NODE_ENV=production`. |
| Schema migrations | Versioned, idempotent scripts in `backend/scripts/migrations/NNN-description.js`, tracked in a `migrations` collection. Mongoose defaults cover additive changes. Migrations are only needed for renames and back-fills. |
