# My Todo — Phase 04 completion report

## Implemented

- Extended tasks with notes, checklist items, recurrence rules, dependencies, reminders, subtasks, activity records, duplicate and bulk operations.
- Recurrence supports daily, weekly, monthly, yearly and custom day intervals. A backend scheduler runs every minute and uses unique occurrence keys to prevent duplicate generated tasks.
- Dependency references are owner-checked. Self-dependencies and dependency cycles are rejected. Deleting a task removes references to it from other owned tasks.
- Added owner-scoped saved task views, with create, apply, update and delete controls in My Tasks.
- Expanded search to task title, description, tags, project name and category name; existing status, priority, date, project, category and sorting filters can be combined.
- Added analytics date presets and custom ranges, completion counts, overdue rate, trends, category/priority/status distribution and project completion comparisons based on the user's saved tasks.
- Added persistent in-app notifications, read/unread controls, deletion/clear operations, notification preferences, and scheduled task reminders, due/overdue alerts, project deadlines and recurring task notices. The bell refreshes periodically.
- Replaced Admin overview, users and activity mock data with database-backed endpoints. Admin can search/filter users, inspect account totals/activity, suspend/reactivate, and delete non-admin accounts. Role assignment is now restricted to trusted Super Admin provisioning.
- Added persisted admin registration, maintenance, announcement and per-user limit settings. Registration and resource limits are enforced; maintenance blocks non-admin user APIs.
- Persisted default priority, default task view and notification enablement with the existing theme, date/time and week preferences.
- Updated the API reference in [API.md](../backend/API.md).

## Backend API and data

New models: `TaskActivity`, `SavedView`, `Notification`, and `PlatformSetting`. `Task` and `User` schemas were extended for advanced task fields and settings. Existing `AuditLog` records admin changes, and existing `Session` records are revoked on suspension or role changes.

New routes include:

- `POST /tasks/:taskId/duplicate`, `POST /tasks/bulk`, `GET /tasks/:taskId/activity`, `GET /tasks/:taskId/dependencies`
- Saved view CRUD at `/saved-views`
- Notification list/read/delete/clear routes at `/notifications`
- `GET /admin/overview`, user management routes at `/admin/users`, `/admin/activity`, and `/admin/settings`
- `GET /system/announcement`

## Frontend pages and components

Updated the task form/details/list, My Tasks saved-view controls and bulk toolbar, analytics dashboard, settings, notification bell and new Notifications page. Admin pages now use the real backend rather than mock users and statistics. Admin and user routes remain protected by the existing frontend guards and backend authorization.

## Security

- All task, notification, activity and saved-view queries are scoped to the authenticated owner.
- Admin authorization is checked on the backend against the current database role.
- Password hashes and authentication secrets are excluded from admin responses.
- Admins cannot change their own role/status or delete themselves; suspension invalidates sessions; admin accounts cannot be deleted from user management.
- Admin status, role, deletion and settings changes are audited. IPs are masked in the admin UI.
- Dependency and project/category references are validated against the current owner; search strings are escaped.

## Verification

- Backend lint: passed.
- Backend tests: 11 passed across 4 files, including recurrence calculations and unauthenticated route protection.
- Frontend lint: passed.
- Frontend production build: passed.
- MongoDB integration checks on isolated temporary databases: task creation/update with subtasks, notes, checklist, recurrence and reminder; saved views; duplicate/bulk operations; activity; scheduler-created reminders and recurring tasks; analytics; user preferences; normal-user admin denial; admin overview/user/activity/settings. Temporary verification databases were dropped afterward.
- Existing local service: `GET http://127.0.0.1:5000/health` returned HTTP 200 with MongoDB connected; unauthenticated admin access returned HTTP 401.

## Remaining scope limits

- File attachments are not implemented because the project has no configured upload/storage provider.
- Email/SMS delivery and avatar storage remain unconfigured. Notifications are in-app only.
- The scheduler runs within the API process; use a single API process for local development. Unique MongoDB keys prevent duplicate recurrence/notification records if two runs overlap.
- Activity and registration trend windows are bounded for the dashboard; analytics on a user's workspace use their locally loaded task records.

## Run locally

1. Keep the local MongoDB service running on port `27017`; `backend/.env` should contain `MONGODB_URI=mongodb://127.0.0.1:27017/my_todo_dev`.
2. In `backend/`, run `npm run dev`.
3. In another terminal, in `frontend/`, run `npm run dev`.
4. Open `http://localhost:5173` and sign in. This phase report predates the tenant migration. Follow [Tenant Architecture](TENANT-ARCHITECTURE.md) for current Super Admin provisioning and existing-data migration.

No production deployment was performed. Phase 05 has not been started.
