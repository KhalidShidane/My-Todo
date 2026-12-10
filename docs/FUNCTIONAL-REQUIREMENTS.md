# My Todo — Functional Requirements

| Attribute | Value |
|---|---|
| Document | FUNCTIONAL-REQUIREMENTS.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Related | [DATABASE-DESIGN.md](DATABASE-DESIGN.md), [API-SPECIFICATION.md](API-SPECIFICATION.md), [FRONTEND-ARCHITECTURE.md](FRONTEND-ARCHITECTURE.md) |

---

## 1. Conventions

- **Requirement IDs** use the format `FR-<MODULE>-<NN>`. Modules: `AUTH`, `DASH`, `TASK`, `CAT`, `PROJ`, `CAL`, `NOTIF`, `ANLY`, `SRCH`, `PROF`, `SET`, `ADM`.
- **Business rules** use `BR-<NN>` and apply across modules.
- **Priority** uses MoSCoW: **M** = Must (release-blocking), **S** = Should (expected in v1, can slip one phase), **C** = Could (only if time allows).
- **Acceptance criteria** are testable statements. Unless stated otherwise, every requirement implicitly includes: *the operation is only possible for the authenticated owner of the data, and the backend enforces this.*
- Terms such as *open*, *pending*, *overdue* and *due today* are defined in the [glossary](PROJECT-OVERVIEW.md#10-glossary).

---

## 2. Actors and Permission Matrix

| Capability | Guest | User | Admin |
|---|:---:|:---:|:---:|
| View landing page | ✅ | ✅ (redirected to dashboard) | ✅ (redirected to dashboard) |
| Register / log in / forgot password | ✅ | — | — |
| Reset password via emailed link | ✅ | ✅ | ✅ |
| Own workspace: tasks, projects, categories, calendar, analytics | ❌ | ✅ | ✅ |
| Own notifications, profile, settings, sessions | ❌ | ✅ | ✅ |
| Read or modify **another user's** workspace data | ❌ | ❌ | ❌ |
| Admin dashboard and platform statistics | ❌ | ❌ | ✅ |
| List users and view account metadata (no workspace content) | ❌ | ❌ | ✅ |
| Suspend / activate **non-admin** accounts | ❌ | ❌ | ✅ |
| Suspend self or another admin | ❌ | ❌ | ❌ |
| Manage platform settings | ❌ | ❌ | ✅ |
| View platform activity (audit log) | ❌ | ❌ | ✅ |
| Promote a user to admin | ❌ | ❌ | ❌ (seed script / database operation only in v1) |

---

## 3. Global Business Rules

| ID | Rule |
|---|---|
| BR-01 | Every personal resource (task, category, project, notification, session) belongs to exactly one user. The `owner` (or `user`) reference is set by the server from the authenticated identity and is **immutable**. |
| BR-02 | Resources are never shared between users in v1. |
| BR-03 | A request for a resource that does not exist **or** belongs to another user returns `404 Not Found`, so existence is not revealed. |
| BR-04 | *Overdue* is derived: `status ≠ completed AND dueDate < now`. It is never stored as a status. |
| BR-05 | *Pending* means status `todo`. *Open* means status `todo` or `in_progress`. |
| BR-06 | `completedAt` is set if and only if `status = completed`. Moving away from `completed` clears it. |
| BR-07 | Deleting a category un-assigns it from all of its tasks. Tasks are never deleted by a category deletion. |
| BR-08 | Deleting a project either un-assigns its tasks (default) or deletes them, as the user chooses explicitly. |
| BR-09 | Project progress = completed tasks ÷ total tasks in the project, rounded to the nearest integer percentage. A project with 0 tasks has 0 % progress and shows "No tasks yet". |
| BR-10 | Day, week and month boundaries are computed in the user's profile time zone (IANA name, default detected from the browser at registration). |
| BR-11 | An all-day due date is stored as 23:59:59.999 of the selected day in the user's time zone, with `allDay = true`. |
| BR-12 | Per-user resource limits (defaults, adjustable by admins in platform settings): 10,000 tasks, 200 projects, 100 categories. Each task may hold 50 subtasks and 20 tags. |
| BR-13 | A suspended account loses access immediately: login is refused and existing sessions stop working on their next request. |
| BR-14 | Administrators can see account metadata and aggregate counts only, never task, project, category or notification content of other users. |
| BR-15 | Deletions in v1 are permanent (no trash). Destructive actions require explicit confirmation in the UI. |
| BR-16 | Registration never requires administrator approval. An admin may temporarily close registration platform-wide as an abuse-control measure (FR-ADM-09). This does not create an approval step. |

---

## 4. Functional Requirements by Module

### 4.1 Authentication

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-AUTH-01 | **Registration.** A guest registers with name, email and password. The browser time zone is sent automatically. | M | Given valid input, the account is created with role `user` and status `active`, the user is **signed in immediately** (session cookies issued), and the UI navigates to `/dashboard`. No approval step exists. |
| FR-AUTH-02 | **Unique email.** Email addresses are unique, case-insensitive and trimmed. | M | Registering `Ana@Example.com` when `ana@example.com` exists returns `409 EMAIL_TAKEN`. Emails are stored lowercase. |
| FR-AUTH-03 | **Password policy.** Passwords are 8–72 characters, at most 72 UTF-8 bytes, and contain at least one letter and one digit. | M | Weaker passwords are rejected with field-level messages on both client and server. The client shows a strength hint. |
| FR-AUTH-04 | **Login.** A user logs in with email and password, with an optional "Remember me". | M | Valid credentials issue an access cookie (15 min) and a refresh cookie: a browser-session cookie whose server-side session lasts at most 7 days, or with Remember me a persistent 30-day cookie. The login also updates `lastLoginAt`, and the UI navigates to the originally requested route, or else `/dashboard` (users) or `/admin` (admins). |
| FR-AUTH-05 | **Generic login failure.** | M | Wrong email and wrong password produce the identical response `401 INVALID_CREDENTIALS` with the message "Invalid email or password", in comparable time. |
| FR-AUTH-06 | **Logout.** | M | The current session is revoked server-side, both cookies are cleared, cached client data is purged, and the UI shows `/login`. Other tabs of the same browser also sign out. |
| FR-AUTH-07 | **Logout from all devices.** | S | All sessions of the user are revoked and all outstanding access tokens become invalid on their next use. |
| FR-AUTH-08 | **Password hashing.** | M | Passwords are hashed with bcrypt (cost 12) before storage. Plain-text passwords are never stored, logged or returned. |
| FR-AUTH-09 | **Forgot password.** A guest requests a reset link by email. | M | The response is always the same generic success message whether or not the email exists. If the account exists and is active, an email with a single-use link valid for 30 minutes is sent. |
| FR-AUTH-10 | **Reset password.** | M | A valid, unexpired token allows setting a new password (same policy as FR-AUTH-03). On success the token is invalidated, all sessions are revoked, a security notification and confirmation email are produced, and the user is sent to `/login` with a success message. Invalid or expired tokens show a clear error with a link to request a new one. |
| FR-AUTH-11 | **JWT authentication.** | M | Every protected API request is authenticated by a signed JWT access token read from an HTTP-only cookie. Tokens are never exposed to JavaScript. |
| FR-AUTH-12 | **Secure session management.** | M | Access tokens are refreshed silently using a rotating refresh token. Reuse of an already-rotated refresh token revokes that session. Sessions expire after their lifetime. Users can list and revoke their sessions (FR-SET-08). |
| FR-AUTH-13 | **Session restoration.** | M | Reloading the page or opening a new tab restores the signed-in state without asking for credentials while a valid session exists. A loading screen is shown until this is resolved. |
| FR-AUTH-14 | **Brute-force protection.** | M | Login is rate-limited per IP. After 5 consecutive failed attempts an account is temporarily locked for 15 minutes, returning `429 TOO_MANY_ATTEMPTS` without revealing whether the account exists. |
| FR-AUTH-15 | **Suspended accounts.** | M | A suspended user who enters correct credentials receives `403 ACCOUNT_SUSPENDED` and sees an explanatory message. A suspended user's open sessions fail on the next request with the same error. |
| FR-AUTH-16 | **Registration availability.** | S | When an admin has disabled registration, the register page shows a notice and the API returns `403 REGISTRATION_DISABLED`. |

### 4.2 Dashboard

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-DASH-01 | **Summary counters.** | M | Cards show: Total tasks, Completed, Pending (`todo`), In progress, Overdue, Due today. Each card links to the matching filtered task list. Counts match the task list results exactly. |
| FR-DASH-02 | **Today's tasks.** | M | Shows up to 10 open tasks due today, ordered by due time then priority, with an inline complete checkbox and a "View all" link to `/today`. |
| FR-DASH-03 | **Upcoming deadlines.** | M | Shows up to 5 nearest open task due dates and project deadlines in the next 7 days, each with a relative date ("in 2 days") and a link to the item. |
| FR-DASH-04 | **Productivity overview.** | M | Shows a 7-day chart of tasks completed vs created, the overall completion rate, tasks completed this week, and the current completion streak (consecutive days with at least one completion). |
| FR-DASH-05 | **Quick task creation.** | M | A single-line input creates a task from its title when Enter is pressed. Optional inline controls set due date (Today / Tomorrow / pick) and priority. The new task appears in the relevant widgets without reloading the page. |
| FR-DASH-06 | **Empty and loading states.** | S | A new user sees a welcome message with a call to action to create the first task. Widgets show skeleton placeholders while loading. |
| FR-DASH-07 | **Freshness.** | M | After any task change elsewhere in the app, dashboard data is re-fetched or invalidated so it never shows stale counts after navigation. |

### 4.3 Task Management

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-TASK-01 | **Create task.** | M | Title (1–200 chars) is required. Optional fields: description, status (default `todo`), priority (default `medium`), due date with all-day flag, reminder, category, project, tags, subtasks. The task is created in the user's workspace and returned with `201`. |
| FR-TASK-02 | **Edit task.** | M | Any editable field can be changed individually (partial update). Validation matches creation. `updatedAt` changes. |
| FR-TASK-03 | **Delete task.** | M | Requires confirmation. The task and its notifications are permanently removed. |
| FR-TASK-04 | **View task details.** | M | `/tasks/:id` shows every field, subtasks with progress, category and project chips, and created/updated/completed timestamps. Accessing another user's or a non-existent ID shows a "Task not found" page. |
| FR-TASK-05 | **Mark as completed.** | M | One click on the task checkbox sets status `completed` and `completedAt = now`. The UI updates optimistically and offers **Undo** for 5 seconds. |
| FR-TASK-06 | **Reopen completed task.** | M | Reopening sets status `todo`, clears `completedAt`, and resets reminder/due notification state so future notifications fire again. |
| FR-TASK-07 | **Priorities.** | M | Four levels: `low`, `medium`, `high`, `urgent`. Each is shown with a distinct colour **and** icon and text label (colour is never the only cue). |
| FR-TASK-08 | **Due dates.** | M | A user can set a date only (all-day) or a date and time, change it, or clear it. Dates are displayed in the user's time zone and time format. |
| FR-TASK-09 | **Task statuses.** | M | Three statuses: `todo`, `in_progress`, `completed`. Any status can be set from any other (see §5.1). Status changes obey BR-06. |
| FR-TASK-10 | **Description.** | M | Plain text up to 5,000 characters, with preserved line breaks. Rendered as text (never as HTML). |
| FR-TASK-11 | **Tags.** | M | 0–20 tags per task, each 1–30 characters, normalised to lowercase, letters/digits/space/`-`/`_`, de-duplicated. The input autocompletes from the user's existing tags. |
| FR-TASK-12 | **Subtasks.** | M | Add, rename, toggle complete, delete and reorder subtasks (max 50 per task). The task shows "x / y" subtask progress. Completing all subtasks does **not** auto-complete the task. |
| FR-TASK-13 | **Reminders.** | S | A user can set a reminder time in the future (and not later than the due date when one exists). At that time an in-app `task_reminder` notification is created (FR-NOTIF-03). |
| FR-TASK-14 | **Overdue indicator.** | M | Open tasks past their due date display an "Overdue" badge, and their due date is shown in the danger colour. |
| FR-TASK-15 | **Search, filter and sort.** | M | Provided by the Search & Filtering module (§4.9) on every task list. |
| FR-TASK-16 | **Pagination.** | M | Task lists load 20 items per page by default (max 100) with total count and page navigation or "Load more". |
| FR-TASK-17 | **Assignment integrity.** | M | A task can only be assigned to a category or project owned by the same user. Archived projects cannot receive new tasks. Violations return `422 INVALID_REFERENCE`. |
| FR-TASK-18 | **Task limit.** | M | Creating a task beyond the per-user limit returns `422 RESOURCE_LIMIT_REACHED` with a clear message. |
| FR-TASK-19 | **Smart lists.** | M | `/today` shows overdue and due-today sections. `/upcoming` shows the next 14 days grouped by day, including project deadlines. `/completed` shows completed tasks grouped by completion date, newest first. |

### 4.4 Categories

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-CAT-01 | **Create category.** | M | Name (1–50 chars) is required and unique per user (case-insensitive). Colour is required, either from a 12-colour palette or a custom `#RRGGBB`. Icon is optional, from an allowlisted set. Description is optional (≤ 200 chars). |
| FR-CAT-02 | **Edit category.** | M | Name, colour, icon and description can be changed. Uniqueness is re-validated. All tasks show the new name and colour immediately. |
| FR-CAT-03 | **Delete category.** | M | The confirmation dialog states how many tasks will become uncategorised. After deletion those tasks have no category (BR-07). |
| FR-CAT-04 | **Assign category to task.** | M | A task has zero or one category, chosen in the task form or task details. Lists display a coloured chip. |
| FR-CAT-05 | **Custom colours.** | M | Colours are validated as 6-digit hex. Text placed on a category colour automatically picks a light or dark foreground to keep a contrast ratio of at least 4.5:1. |
| FR-CAT-06 | **Category list.** | M | `/categories` shows all categories with total and open task counts, sorted by name, and links to the task list filtered by category. |
| FR-CAT-07 | **Category limit.** | S | More than 100 categories per user is rejected with `422 RESOURCE_LIMIT_REACHED`. |

### 4.5 Projects

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-PROJ-01 | **Create project.** | M | Name (1–100 chars, unique per user, case-insensitive) is required. Optional: description (≤ 2,000), colour, status (default `active`), start date, deadline (must be ≥ start date). |
| FR-PROJ-02 | **Edit project.** | M | All fields are editable with the same validation. |
| FR-PROJ-03 | **Delete project.** | M | A dialog asks the user to choose between "Keep tasks (remove from project)" (default) and "Delete all N tasks". The chosen strategy is applied atomically. |
| FR-PROJ-04 | **Assign tasks to project.** | M | From the task form, the task details page, or quick-add on the project page (pre-filled project). A task belongs to at most one project. |
| FR-PROJ-05 | **Progress tracking.** | M | Each project shows a progress bar and percentage (BR-09), plus counts of open, completed and overdue tasks. Values update after task changes. |
| FR-PROJ-06 | **Deadlines.** | M | Projects show their deadline and an "Overdue" badge when the deadline has passed and status is not `completed` or `archived`. Deadline-approaching notifications are produced (FR-NOTIF-04). Deadlines appear in the calendar. |
| FR-PROJ-07 | **Status management.** | M | Statuses: `planning`, `active`, `on_hold`, `completed`, `archived`. Setting `completed` records `completedAt`. If the project still has open tasks, the UI warns before completing it (tasks are not auto-completed). |
| FR-PROJ-08 | **Archived projects.** | S | Archived projects are hidden from the default project list and the task-form project picker. They can be viewed through the status filter and restored. |
| FR-PROJ-09 | **Project details.** | M | `/projects/:id` shows project info, progress, and the project's tasks with the full filter, sort and search toolbar. |
| FR-PROJ-10 | **Project list.** | M | `/projects` lists projects as cards with progress, filterable by status, sortable by name, deadline or creation date, and searchable by name. |
| FR-PROJ-11 | **Project limit.** | S | More than 200 projects per user is rejected with `422 RESOURCE_LIMIT_REACHED`. |

### 4.6 Calendar

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-CAL-01 | **Monthly view.** | M | A 6 × 7 grid that starts on the user's preferred week start. Each day shows up to 3 task chips plus "+N more", which opens the day view. |
| FR-CAL-02 | **Weekly view.** | M | Seven columns with an all-day row and timed tasks placed in hour slots. |
| FR-CAL-03 | **Daily view.** | M | One day: an all-day section and timed tasks in chronological order, including project deadlines. |
| FR-CAL-04 | **Display tasks by due date.** | M | Tasks appear on the local date of their `dueDate`. Completed tasks are shown struck through and can be hidden with a toggle. Chips use the category colour, or a neutral colour when uncategorised, plus a priority icon. |
| FR-CAL-05 | **Date navigation.** | M | Previous, Next and Today buttons, plus a date picker. The current view and date are stored in the URL (`/calendar?view=week&date=2026-11-26`) so they survive reloads and can be bookmarked. |
| FR-CAL-06 | **Upcoming deadlines panel.** | M | A side panel (stacked below the grid on mobile) lists open tasks and project deadlines for the next 7 days. |
| FR-CAL-07 | **Open and create from calendar.** | S | Clicking a task opens its details. Clicking an empty day or slot opens the create-task form pre-filled with that date or time. |
| FR-CAL-08 | **Mobile layout.** | S | On screens narrower than 640 px the month view becomes an agenda list grouped by day. |

### 4.7 Notifications

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-NOTIF-01 | **Task deadline (due soon).** | M | When an open task's due date is within the user's lead time (default 24 h, options 1/3/6/12/24/48 h), one `task_due_soon` notification is created for that due date. |
| FR-NOTIF-02 | **Overdue task.** | M | When an open task becomes overdue, one `task_overdue` notification is created for that due date. |
| FR-NOTIF-03 | **Task reminder.** | S | When a task's `reminderAt` is reached and the task is open, one `task_reminder` notification is created. |
| FR-NOTIF-04 | **Project deadline.** | S | When a project's deadline is within the lead time and the project is not `completed` or `archived`, one `project_due_soon` notification is created. |
| FR-NOTIF-05 | **Security notifications.** | S | Password change and password reset create an `account_security` notification. These cannot be disabled. |
| FR-NOTIF-06 | **No duplicates.** | M | Each trigger produces at most one notification. Changing a due date, deadline or reminder, or reopening a task, re-arms the corresponding trigger. |
| FR-NOTIF-07 | **Notification centre.** | M | A bell icon in the top bar shows the unread count (capped display "99+"). It opens a panel listing notifications newest first, with type icon, title, message and relative time, and with pagination ("Load more"). Clicking a notification marks it read and navigates to the related task or project. |
| FR-NOTIF-08 | **Mark as read.** | M | A single notification can be marked read or unread. "Mark all as read" updates every unread notification. |
| FR-NOTIF-09 | **Delete notifications.** | M | A single notification can be deleted. "Clear read notifications" deletes all read ones after confirmation. |
| FR-NOTIF-10 | **Delivery timing.** | M | New notifications appear in the UI within about 2 minutes of their trigger time: the scheduler runs every 60 seconds, and the unread count is polled every 60 seconds while the tab is visible. A toast announces newly arrived notifications. |
| FR-NOTIF-11 | **Preferences honoured.** | M | Disabled notification types are not created (FR-SET-06). |
| FR-NOTIF-12 | **Retention.** | S | Notifications are deleted automatically 90 days after creation. Deleting a task or project deletes its notifications. |

### 4.8 Productivity Analytics

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-ANLY-01 | **Daily productivity.** | M | A chart of tasks created and completed per day for a selectable range (last 7, 14 or 30 days; max 90). |
| FR-ANLY-02 | **Weekly productivity.** | M | Created and completed per week (weeks start on the user's preferred day) for the last 12 weeks (max 52). |
| FR-ANLY-03 | **Monthly productivity.** | M | Created and completed per calendar month for the last 12 months (max 24). |
| FR-ANLY-04 | **Completion statistics.** | M | For the selected range: tasks completed; on-time rate (completed on or before due date ÷ completed with a due date); average time to complete (hours/days from creation to completion); current and longest streak. Snapshot: overall completion rate (completed ÷ total). |
| FR-ANLY-05 | **Task distribution.** | M | Counts by status, by category (including "Uncategorised") and by project (including "No project"). |
| FR-ANLY-06 | **Priority distribution.** | M | Counts of open tasks by priority, and of all tasks by priority. |
| FR-ANLY-07 | **Charts.** | M | Rendered with Recharts: line or area for trends, bar for distributions, donut for status/priority shares. Colours follow the active theme. Every chart has a text summary and an accessible data-table alternative. |
| FR-ANLY-08 | **Range control.** | M | A segmented control switches Day/Week/Month. A range selector changes the period. The selection is kept in the URL. |
| FR-ANLY-09 | **Empty state.** | S | With no data, charts show an explanatory empty state instead of empty axes. |
| FR-ANLY-10 | **Time-zone correctness.** | M | All bucketing (day/week/month) uses the user's time zone (BR-10). |

### 4.9 Search and Filtering

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-SRCH-01 | **Search by title.** | M | A search box finds tasks whose title contains the query (case-insensitive, partial match). Input is debounced by 300 ms. |
| FR-SRCH-02 | **Search by description.** | M | The same query also matches description text. Title matches are not ranked separately in v1; the active sort order applies. |
| FR-SRCH-03 | **Filter by status.** | M | Multi-select among `todo`, `in_progress`, `completed`. |
| FR-SRCH-04 | **Filter by priority.** | M | Multi-select among the four priorities. |
| FR-SRCH-05 | **Filter by category.** | M | Select one category or "Uncategorised". |
| FR-SRCH-06 | **Filter by project.** | M | Select one project or "No project". |
| FR-SRCH-07 | **Filter by due date.** | M | Presets: Overdue, Today, This week, Next 7 days, No due date, plus a custom from–to range. |
| FR-SRCH-08 | **Filter by tag.** | S | Select one or more tags (matches tasks having any selected tag). |
| FR-SRCH-09 | **Sorting.** | M | Sort by due date, priority, creation time, title or completion date, ascending or descending. Tasks without a due date sort after dated tasks. |
| FR-SRCH-10 | **Combination rules.** | M | Different filter fields combine with AND. Multiple values within one field combine with OR. |
| FR-SRCH-11 | **URL persistence.** | M | Search, filters, sort and page are reflected in the URL query string. Reloading or sharing the URL reproduces the same list. |
| FR-SRCH-12 | **Feedback.** | M | The result count is shown, plus a visible "Clear filters" action and an empty state "No tasks match your filters". |
| FR-SRCH-13 | **Safety.** | M | Queries are limited to 100 characters, special characters are matched literally, and searches only ever cover the user's own tasks. |

### 4.10 User Profile

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-PROF-01 | **View profile.** | M | `/profile` shows avatar, name, email (read-only), job title, bio, time zone, member-since date and last login. |
| FR-PROF-02 | **Update name.** | M | Name is 2–60 characters, trimmed. The change is reflected immediately in the top bar. |
| FR-PROF-03 | **Update profile information.** | M | Job title (≤ 100), bio (≤ 280) and time zone (valid IANA name, chosen from a searchable list) are editable. |
| FR-PROF-04 | **Change password.** | M | Requires the current password and a new password meeting FR-AUTH-03, entered twice on the client. On success, all **other** sessions are revoked and the current session stays signed in. A wrong current password returns `400 INVALID_CURRENT_PASSWORD`. |
| FR-PROF-05 | **Profile avatar.** | S | Upload a JPEG, PNG or WebP image ≤ 2 MB. It is stored as a square image (center crop, 256 × 256). Removing the avatar falls back to an initials avatar coloured from the user's name. |
| FR-PROF-06 | **Initials fallback.** | M | Users without an uploaded avatar always display an initials avatar, so the UI never shows a broken image. |

### 4.11 Settings

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-SET-01 | **Dark Mode.** | M | Selecting Dark applies the dark palette to every screen, including charts, calendar, modals and toasts, with WCAG AA contrast. |
| FR-SET-02 | **Light Mode.** | M | Selecting Light applies the light palette everywhere with WCAG AA contrast. |
| FR-SET-03 | **System mode and theme preferences.** | M | Selecting System follows the OS `prefers-color-scheme` and switches live when the OS changes. Default for new users: System. An accent colour (indigo, blue, emerald, rose, amber, violet) is also selectable. |
| FR-SET-04 | **Theme persistence.** | M | The theme applies before first paint (no flash of the wrong theme), persists across reloads on the device, and syncs to the account so it follows the user to other devices after login. A quick toggle is available in the top bar. Guests can toggle the theme on public pages (stored locally only). |
| FR-SET-05 | **Calendar and time preferences.** | S | Week starts on Sunday or Monday (default Monday). Time format 12 h or 24 h (default 24 h). |
| FR-SET-06 | **Notification preferences.** | M | Toggles for due-soon, overdue, reminders and project deadlines (all default on), and the due-soon lead time (1, 3, 6, 12, 24 or 48 h; default 24 h). Security notifications are always on and shown as non-editable. |
| FR-SET-07 | **Account settings.** | M | Shows the account email and role, and links to change the password (profile). Includes "Sign out of all devices". |
| FR-SET-08 | **Active sessions.** | S | Lists the user's active sessions (browser/OS summary, masked IP address such as `203.0.113.xxx`, created, last used), marks the current one, and allows revoking any session. Revoking the current session behaves like logout. |
| FR-SET-09 | **Privacy settings: data export.** | S | "Download my data" produces a JSON file with the user's profile, settings, categories, projects, tasks and notifications. Limited to 3 exports per 24 h. |
| FR-SET-10 | **Privacy settings: account deletion.** | M | "Delete account" requires the current password and typing `DELETE`. It permanently deletes the user and all workspace data, ends all sessions and returns to the landing page. Admin accounts cannot self-delete while they are the only active admin. |
| FR-SET-11 | **Privacy information.** | S | The privacy section explains in plain language what data is stored, that administrators cannot see workspace content, and the retention periods (notifications 90 days, audit records 180 days). |
| FR-SET-12 | **Immediate feedback.** | M | Each setting change is applied immediately in the UI and confirmed with a toast. On server failure the UI reverts and shows an error. |

### 4.12 Admin Dashboard

| ID | Requirement | Pri | Acceptance criteria |
|---|---|:---:|---|
| FR-ADM-01 | **Super-Admin-only access.** | M | Every `/admin` route and `/api/v1/admin/*` endpoint requires role `super_admin`. Users receive a 403 page or `403 FORBIDDEN`. The admin UI code is loaded only for the Super Admin. |
| FR-ADM-02 | **Total registered users.** | M | Card with the total number of accounts and new registrations in the last 7 and 30 days. |
| FR-ADM-03 | **Active users.** | M | Two clearly labelled metrics: *Active accounts* (status `active`) and *Recently active users* (activity in the last 7 / 30 days). |
| FR-ADM-04 | **Suspended users.** | M | Card with the number of suspended accounts, linking to the user list filtered by status `suspended`. |
| FR-ADM-05 | **Platform statistics.** | M | Total tasks, completed tasks, platform completion rate, tasks created in the last 7 days, total projects and categories. A 30-day chart shows daily registrations and tasks created. Aggregate numbers only. |
| FR-ADM-06 | **User management list.** | M | `/admin/users` shows a paginated table (name, email, role, status, registered, last active, task count), searchable by name or email, filterable by status and role, and sortable. |
| FR-ADM-07 | **User detail.** | M | A detail drawer shows account metadata, aggregate counts (tasks, completed tasks, projects, categories), active session count and suspension history fields. No workspace content is shown. |
| FR-ADM-08 | **Suspend and activate accounts.** | M | An admin suspends a non-admin account with a required reason (10–500 chars), or reactivates a suspended account. Suspension takes effect immediately (BR-13). Admins cannot change their own status or another admin's status. Every change is recorded in the audit log. |
| FR-ADM-09 | **Platform settings.** | M | `/admin/settings` lets admins toggle registration open/closed, toggle maintenance mode with a message (non-admins see a maintenance page; admins keep access), publish or remove an announcement banner (info/warning/success) shown to all signed-in users, and adjust per-user resource limits. Changes are audited and take effect within 60 seconds. |
| FR-ADM-10 | **Platform activity monitoring.** | M | `/admin/activity` lists audit events (registrations, logins, failed logins, password resets, refresh-token reuse, suspensions, activations, settings changes) with time, actor, target, IP (masked) and filters by event type, user and date range. The admin dashboard shows the 10 most recent events. |
| FR-ADM-11 | **Admin provisioning.** | M | The first admin account is created by a backend seed script using environment variables. There is no UI to grant the admin role in v1. |

---

## 5. Status Lifecycles

### 5.1 Task Status

Any status can be set directly. The diagram shows the typical transitions and their side effects.

```mermaid
stateDiagram-v2
    [*] --> todo : create
    todo --> in_progress : start
    in_progress --> todo : move back
    todo --> completed : complete
    in_progress --> completed : complete
    completed --> todo : reopen
    note right of completed
        completedAt is set on entry
        and cleared on exit
    end note
```

### 5.2 Project Status

```mermaid
stateDiagram-v2
    [*] --> active : create default
    [*] --> planning : create as planning
    planning --> active : start
    active --> on_hold : pause
    on_hold --> active : resume
    active --> completed : complete
    completed --> active : reopen
    planning --> archived : archive
    active --> archived : archive
    on_hold --> archived : archive
    completed --> archived : archive
    archived --> active : restore
```

---

## 6. Key User Journey — First Use

```mermaid
flowchart TD
    A["Visitor opens /"] --> B["Clicks Get started"]
    B --> C["/register: name, email, password"]
    C --> D{"Server validation passes?"}
    D -- No --> C
    D -- Yes --> E["Account created as active user<br/>session cookies issued"]
    E --> F["/dashboard with welcome empty state"]
    F --> G["Quick add: types a title, presses Enter"]
    G --> H["Task appears in dashboard widgets"]
```

---

## 7. Requirements Summary

| Module | Must | Should | Could | Total |
|---|:---:|:---:|:---:|:---:|
| Authentication | 14 | 2 | 0 | 16 |
| Dashboard | 6 | 1 | 0 | 7 |
| Task Management | 18 | 1 | 0 | 19 |
| Categories | 6 | 1 | 0 | 7 |
| Projects | 9 | 2 | 0 | 11 |
| Calendar | 6 | 2 | 0 | 8 |
| Notifications | 8 | 4 | 0 | 12 |
| Productivity Analytics | 9 | 1 | 0 | 10 |
| Search & Filtering | 12 | 1 | 0 | 13 |
| User Profile | 5 | 1 | 0 | 6 |
| Settings | 8 | 4 | 0 | 12 |
| Admin Dashboard | 11 | 0 | 0 | 11 |
| **Total** | **112** | **20** | **0** | **132** |

Traceability from each module to collections, API endpoints and frontend routes is in [PHASE-01-REPORT.md §8](PHASE-01-REPORT.md#8-traceability-matrix).
