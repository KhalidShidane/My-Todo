# Tenant and Super Admin Architecture

Taskly now uses a personal workspace per account. A normal registration creates one `Tenant` and one `User`, with the user linked as the tenant owner. Tenant membership is stored on the authenticated user record; request bodies, query strings, and URL parameters cannot choose a tenant.

## Roles and administration

- The only roles are `user` and `super_admin`. Public registration defaults to `user` and rejects extra role fields.
- MongoDB has a partial unique index that permits no more than one `super_admin` document. The protected seed command provisions the trusted account and refuses to create a second one.
- Authorization reads the role from the database. The Super Admin console manages account and aggregate usage information, user and tenant status, eligible user deletion, system settings, and audit events. It does not provide workspace-content inspection or impersonation.
- Super Admin deletion, status changes, and workspace suspension are blocked through the API.

## Tenant-scoped data

`Task`, `Project`, `Category`, `Goal`, `Notification`, `SavedView`, `TaskActivity`, and the AI Study Planner's `StudyPlan`, `StudyTopic`, `StudySession` and `AiUsage` store an immutable `tenantId`. Their query guard requires that tenant field on reads, updates, deletes, and aggregate pipelines unless a narrowly named server-side system/admin bypass is supplied. Business APIs resolve `req.tenant` from the authenticated user’s database record, and resource lookups combine resource IDs with that tenant. Project/category references and task dependencies are checked against the same tenant. The task owner remains the creator/audit actor; tenant membership is the access boundary.

Tenant settings use `/api/v1/workspace`. `/api/v1/admin/tenants` provides paginated platform metadata and counts; the details route returns owner metadata and aggregate counts only.

## Safe migration

Do not point a migration at production until you have a verified database backup and a maintenance window. The migration script does not delete data and is idempotent.

1. Set `SUPER_ADMIN_EMAIL` to the existing account that should retain platform access.
2. From `backend/`, run `npm run db:migrate-tenants`. This is a read-only dry run and reports accounts, tenant creation, resource backfills, and legacy role changes.
3. Review the report, resolve orphan resource records, and take and verify a database backup.
4. Run `npm run db:migrate-tenants -- --apply` to create/attach tenants, backfill resource `tenantId` fields, demote legacy admin roles, promote the selected account, and record role changes in audit logs. Re-running is safe.
5. Run `npm run db:indexes` to build tenant indexes and the single-Super-Admin unique index. Check index creation output and application health before opening traffic.
6. For a new installation, set `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME`, and `SEED_SUPER_ADMIN_PASSWORD` in the trusted backend environment, then run `npm run seed:admin`. The command never prints the password and refuses a second Super Admin.

The migration is deliberately not run by application startup. It requires an operator to choose the retained Super Admin and review a backup first. No production database was migrated as part of code changes.

## Verification limits

Unit tests cover route authentication, role validation, and tenant query guards. A full two-tenant HTTP integration suite needs a disposable MongoDB replica set; never point that suite at production data. The architecture’s resource scoping is enforced in the API and model middleware, but live cross-tenant integration verification is still required after configuring a dedicated test database.
