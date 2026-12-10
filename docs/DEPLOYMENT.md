# Production deployment and operations

This document describes the current Vercel frontend and Render API setup. The checked-in deployment files prepare the services; an authenticated project, production secrets, Atlas database, SMTP provider and owned domain are still required to deploy and verify them.

## Architecture

- Frontend: React/Vite static build deployed from `frontend/` to Vercel.
- API: Express 5 service deployed from `backend/` to Render.
- Database: MongoDB Atlas, using a replica set so multi-document transactions are available.
- Authentication: HTTP-only access and refresh cookies. In production, both cookies require HTTPS.

For cookie authentication, use a frontend and API hostname under the same registrable domain, such as `app.example.com` and `api.example.com`. The app and API should use HTTPS. The current cookies use `SameSite=Lax` and `SameSite=Strict`; Vercel's and Render's unrelated default hostnames are cross-site and are not a supported production cookie arrangement. Set exact CORS origins; do not use `*` with credentials.

## Vercel frontend

The root `vercel.json` installs and builds the frontend and rewrites SPA routes to `index.html`. Create a Vercel project connected to this repository with the project root at the repository root. Set this build-time variable in Vercel:

| Variable | Value |
| --- | --- |
| `VITE_API_URL` | `https://api.<your-domain>/api/v1` |

Set the custom frontend domain (for example `app.<your-domain>`) in Vercel and use that exact origin for the API's `CLIENT_URL` and `CORS_ORIGINS`. `VITE_*` values are public build-time configuration; never place secrets there.

## Render API

`render.yaml` describes the Node API service and its health check. Connect the repository as a Render Blueprint or create a Node web service with:

- Root directory: `backend`
- Build command: `npm ci`
- Start command: `npm start`
- Health check path: `/health`

Configure these values in the Render service. The YAML generates `JWT_ACCESS_SECRET`; keep the generated value private and retain a secure backup for planned secret rotation.

| Variable | Production value |
| --- | --- |
| `MONGODB_URI` | Atlas URI scoped to a dedicated least-privilege app database user |
| `CLIENT_URL` | Exact HTTPS frontend origin; used in password reset links |
| `CORS_ORIGINS` | Comma-separated exact HTTPS origins, normally the frontend origin only |
| `COOKIE_SECURE` | `true` |
| `RATE_LIMIT_ENABLED` | `true` |
| `EMAIL_TRANSPORT` | `smtp` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS` | Values from the chosen mail provider |
| `EMAIL_FROM` | Verified sender address for Taskly |

Keep the service on one API instance unless rate limiting is moved to a shared store. Express's current rate-limit configuration uses its in-memory default store, which does not coordinate counters between instances. Atlas IP access should be restricted to the service's stable egress IPs where available; avoid opening access to all addresses as a permanent rule.

The application starts its recurring notification and task scheduler in each API process. Recurrence creation and notification writes have database deduplication protection, but production monitoring should still alert on scheduler errors.

Create the one Super Admin through the reviewed one-off `npm run seed:admin` script in a trusted maintenance environment. Provide `SEED_SUPER_ADMIN_EMAIL`, `SEED_SUPER_ADMIN_NAME` and a unique `SEED_SUPER_ADMIN_PASSWORD` (at least 12 characters) only for that command, then remove those temporary values. Do not expose the seed password in a checked-in file, persistent service variable, shell history or log. See [Tenant Architecture](TENANT-ARCHITECTURE.md) for the required legacy data migration before production rollout.

## MongoDB Atlas backup and recovery

1. Create a dedicated production cluster and application database user with only the permissions required for that database. Store the URI only in Render secrets.
2. Restrict Atlas network access to the API service's egress addresses, or use a private network connection supported by the selected plans.
3. Enable Atlas automated backups/snapshots and choose retention that meets the business recovery target. Atlas backup policy is configured in Atlas; the application does not create or verify backups.
4. Before the first production launch, review declared Mongoose indexes and run `npm run db:indexes` from a Render one-off shell or secure maintenance environment. This command creates model indexes and does not alter documents. Re-run it after reviewed schema/index changes.
5. Record the recovery point objective and recovery time objective with the service owner. Before a recovery, pause application writes, restore to a separate cluster/database, verify key collections and indexes, then change the Render URI during an approved maintenance window.
6. Run a periodic restore drill against a non-production database. Never test restore by overwriting production data.

Schema indexes are declared in Mongoose models. Automatic index builds are disabled by the production server; run the explicit index command above as a deployment step and monitor Atlas during index creation. Do not run destructive database commands against production.

## Domain and HTTPS

1. Choose and register a domain you control. No domain is assumed by this project.
2. Add `app.<domain>` to Vercel and `api.<domain>` to Render; configure the DNS records each provider supplies and wait for TLS certificates.
3. Set `VITE_API_URL=https://api.<domain>/api/v1` in Vercel, and set `CLIENT_URL=https://app.<domain>` plus `CORS_ORIGINS=https://app.<domain>` in Render.
4. Redeploy the frontend after changing `VITE_API_URL`; it is compiled into the frontend bundle.
5. Verify `/health`, registration, login, refresh, logout, password reset delivery, protected API requests, and browser cookie behavior on the final HTTPS domains.

## Smoke test after deployment

Use a disposable test account, not real user accounts. Verify the frontend and `/health`, then register/login/logout, create/edit/delete a task, create a project and category, save a goal, view calendar/analytics, and test notifications. Verify an account cannot read or mutate another account's resources, and verify ordinary users receive `403` on admin endpoints. Check both themes and desktop/tablet/mobile layouts. Delete only the disposable account through the UI after verification.

The repository does not yet include automated browser end-to-end tests or a multi-account MongoDB integration suite; deployment smoke testing remains a required manual step until those are added.

## Local troubleshooting

- API exits during startup: verify the required variables in `backend/.env`; secrets are deliberately not printed here.
- `/health` returns `503`: confirm MongoDB Atlas is reachable from the service and `MONGODB_URI` is correct.
- Browser reports CORS errors: include the exact frontend origin in `CORS_ORIGINS`, enable credentials (already configured by the API), and use HTTPS in production.
- Login succeeds but later API requests appear signed out: confirm frontend and API use HTTPS hostnames under the same registrable domain and inspect cookie policy in browser devtools.
- Password reset email is missing: verify SMTP sender/domain, credentials and provider delivery logs; production startup rejects the development `log` transport.
- Route refresh returns a Vercel 404: confirm the repository-root Vercel project uses the checked-in `vercel.json` rewrite.
