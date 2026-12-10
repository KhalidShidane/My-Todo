# My Todo — Non-Functional Requirements

| Attribute | Value |
|---|---|
| Document | NON-FUNCTIONAL-REQUIREMENTS.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Related | [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md), [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md) |

---

## 1. Conventions

- IDs use `NFR-<AREA>-<NN>`.
- Every requirement has a **measurable target** and a **verification method**. A requirement without a measurement is a guideline and is labelled as such.
- "p95" means the 95th percentile over a measurement window of at least 15 minutes under the reference load (§4.1).
- Targets apply to the **production** environment (paid tiers, see §11). Development and free-tier environments are exempt from availability and latency targets.

---

## 2. Security

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-SEC-01 | Passwords are hashed with bcrypt. | Cost factor 12. Hash time 100–400 ms on the production instance, with the cost adjusted between 10 and 13 to stay in range. | Unit test asserts the cost prefix `$2b$12$`. Benchmark on Render during Phase 09. |
| NFR-SEC-02 | Authentication tokens are not readable by JavaScript. | 100 % of auth cookies set `HttpOnly`. In production also `Secure` and `SameSite` (`Lax` access, `Strict` refresh). | Integration test inspects `Set-Cookie`. Manual browser check. |
| NFR-SEC-03 | Access-token lifetime is short. | 15 minutes. Refresh lifetime 7 days (30 days with Remember me). | Config test. JWT `exp − iat = 900`. |
| NFR-SEC-04 | Data isolation is enforced server-side. | 0 endpoints return or modify another user's resource. Cross-tenant attempts return `404`. | Cross-tenant integration suite covering every owned-resource endpoint (see [SECURITY-ARCHITECTURE.md §9](SECURITY-ARCHITECTURE.md#9-ownership-verification-and-data-isolation)). |
| NFR-SEC-05 | All input is validated. | 100 % of routes that accept body, query or params have a Zod schema. Unknown body keys are rejected. | Route registry test asserts that every route has a `validate()` middleware. Code review checklist. |
| NFR-SEC-06 | Brute-force resistance. | Login limited to 10 attempts / 15 min / IP. Account lock for 15 min after 5 consecutive failures. | Integration tests for the 11th request (`429`) and the 6th failure (`429 TOO_MANY_ATTEMPTS`). |
| NFR-SEC-07 | Transport security. | HTTPS only. HSTS `max-age=31536000; includeSubDomains` on frontend and API. TLS 1.2+ (platform-managed). | Header scan (e.g. securityheaders.com). Atlas TLS enforced by default. |
| NFR-SEC-08 | Secure headers. | Frontend achieves grade **A** on a security-header scanner. The API sends Helmet defaults plus `Cache-Control: no-store` on authenticated responses. | Scanner report attached to the Phase 09 release checklist. |
| NFR-SEC-09 | Dependency hygiene. | 0 known high or critical vulnerabilities in production dependencies at release. Lockfiles committed. | `npm audit --omit=dev --audit-level=high` in CI. |
| NFR-SEC-10 | Secrets management. | 0 secrets in the repository or the frontend bundle. JWT secret ≥ 256 bits of entropy. | Secret scanning (gitleaks or GitHub secret scanning). The backend env schema rejects short secrets at startup. |
| NFR-SEC-11 | OWASP alignment. | All OWASP Top 10 (2021) categories are addressed in the threat model, and ASVS v4 Level 1 controls are satisfied. | Phase 08 security review against the ASVS L1 checklist. |
| NFR-SEC-12 | Errors leak no internals. | 0 stack traces, query fragments or library messages in production error responses. | Integration test forces a 500 and asserts the generic body. |

---

## 3. Performance

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-PERF-01 | API latency for CRUD endpoints (tasks, categories, projects, notifications, users). | p95 ≤ 300 ms, p99 ≤ 800 ms, server-side, at reference load. | Load test (k6 or autocannon) against staging in Phase 08. `pino-http` response-time logs in production. |
| NFR-PERF-02 | API latency for aggregation endpoints (analytics, dashboard overview, calendar, admin stats). | p95 ≤ 800 ms for a user with 10,000 tasks. | Load test with a seeded heavy-user dataset. |
| NFR-PERF-03 | Authentication endpoint latency. | Login and register p95 ≤ 700 ms (dominated by bcrypt). | Load test. |
| NFR-PERF-04 | Index coverage. | 100 % of owner-scoped list and count queries use an index (no `COLLSCAN` in `explain()`). | Automated `explain()` assertions in integration tests for list queries. Atlas Performance Advisor review. |
| NFR-PERF-05 | Frontend Core Web Vitals (p75, mobile, 4G). | LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. | Lighthouse CI and Vercel Speed Insights. |
| NFR-PERF-06 | Lighthouse scores. | Performance ≥ 90 desktop / ≥ 80 mobile. Accessibility ≥ 95. Best Practices ≥ 95. | Lighthouse CI on `/`, `/login`, `/dashboard`. |
| NFR-PERF-07 | JavaScript bundle budget (gzip). | Public routes (landing/auth) initial JS ≤ 200 KB. Authenticated app shell ≤ 300 KB. Any lazy route chunk ≤ 150 KB. Recharts loaded only on chart routes. | `vite build` report plus a bundle-size check in CI. |
| NFR-PERF-08 | Response size. | Paginated list responses ≤ 100 KB at the default page size (20). | Integration test on a seeded dataset. |
| NFR-PERF-09 | Perceived responsiveness. | Task completion toggle, notification read and settings toggles reflect in the UI in < 100 ms (optimistic update). | Manual and Playwright timing check. |
| NFR-PERF-10 | Search responsiveness. | Search results update ≤ 600 ms after the user stops typing (300 ms debounce + API). | Playwright test on a seeded dataset of 2,000 tasks. |

---

## 4. Scalability

### 4.1 Reference Load and Capacity Plan

| Dimension | Launch target (year 1) | Design headroom |
|---|---|---|
| Registered users | 10,000 | 100,000 |
| Daily active users | 1,000 | 10,000 |
| Peak concurrent active users | 100 | 1,000 |
| Peak API throughput | 50 requests/s | 500 requests/s |
| Average tasks per user | 200 | — |
| Maximum tasks per user | 10,000 (enforced limit) | 10,000 |
| Estimated task storage (launch) | ≈ 2 M tasks × ~1 KB ≈ 2 GB data + ≈ 1 GB indexes | Atlas tier upgrade or sharding by `owner` |

### 4.2 Requirements

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-SCAL-01 | Stateless API. | No per-user state held in process memory between requests. Any instance can serve any request. | Architecture review. Run two instances in staging and verify sessions work across them. |
| NFR-SCAL-02 | Horizontal scaling. | The API scales to ≥ 2 Render instances without code changes. Shared-state components (rate-limit store, scheduler) have a documented multi-instance mode. | Staging test with 2 instances. See [BACKEND-ARCHITECTURE.md §14](BACKEND-ARCHITECTURE.md#14-background-jobs-scheduler). |
| NFR-SCAL-03 | Bounded queries. | Every list endpoint is paginated (max `limit` 100), except categories, which are bounded by the 100-per-user limit. | API contract tests. |
| NFR-SCAL-04 | Bounded per-user data. | Resource limits from BR-12 are enforced server-side. | Integration tests. |
| NFR-SCAL-05 | Connection management. | Mongoose `maxPoolSize` 20 per instance. Total connections stay below the Atlas tier limit at the maximum instance count. | Config review. Atlas connection metrics. |
| NFR-SCAL-06 | Scheduler scalability. | A scheduler run processes ≥ 5,000 due items in ≤ 30 s using batched cursors (batch 500). | Load test with seeded due tasks. |
| NFR-SCAL-07 | Shard-readiness (guideline). | All owned collections carry `owner` as the leading field of their main indexes, making `owner` a natural shard key if ever required. | Index review. |

---

## 5. Maintainability

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-MAINT-01 | Language rule. | 0 TypeScript files or configs (`*.ts`, `*.tsx`, `tsconfig*.json`) in the repository. | CI check: `git ls-files '*.ts' '*.tsx' 'tsconfig*.json'` returns nothing. |
| NFR-MAINT-02 | Linting and formatting. | 0 ESLint errors. Prettier formatting enforced. Flat config `eslint.config.js` in each package. | CI lint job blocks merges. |
| NFR-MAINT-03 | Layered backend. | Controllers contain no database calls. Models contain no HTTP concerns. Services contain no `req`/`res`. | ESLint `no-restricted-imports` rules plus code review. |
| NFR-MAINT-04 | Feature-based frontend. | Feature code lives under `src/features/<feature>/`. Cross-feature imports only go through shared `components/`, `hooks/` and `lib/`. | ESLint import-boundary rule. |
| NFR-MAINT-05 | Test coverage. | Backend services ≥ 80 % lines. Backend overall ≥ 70 %. Frontend `lib/`, slices and hooks ≥ 60 %. Critical E2E journeys (register, login, task CRUD, admin suspend) 100 % automated. | Vitest coverage report and Playwright suite in CI. |
| NFR-MAINT-06 | File size guideline. | Source files ≤ 400 lines (guideline). Functions ≤ 60 lines (guideline). | Lint warnings (`max-lines`). |
| NFR-MAINT-07 | Documentation currency. | `docs/` is updated in the same change as any contract change (API, schema, env var). Each phase ends with a phase report. | Pull-request checklist. |
| NFR-MAINT-08 | Dependency freshness. | Dependencies reviewed monthly. No major version more than 12 months behind. | Dependabot or Renovate. |
| NFR-MAINT-09 | Conventional commits. | Commit messages follow Conventional Commits. | commitlint in a pre-commit hook (optional, proposed). |

---

## 6. Reliability

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-REL-01 | Backups. | Daily snapshots retained ≥ 7 days (Atlas M10+ Cloud Backup). | Atlas backup policy screenshot in the runbook. Quarterly restore drill. |
| NFR-REL-02 | Recovery objectives. | RPO ≤ 24 h. RTO ≤ 4 h. | Restore drill timing. |
| NFR-REL-03 | Atomic multi-document operations. | Project deletion with task cascade, category deletion with unassignment, and account deletion run inside MongoDB transactions: all or nothing. | Integration tests that inject a failure mid-operation. |
| NFR-REL-04 | Idempotent background jobs. | Re-running or concurrently running the scheduler creates 0 duplicate notifications. | Unique `(owner, dedupeKey)` index plus a concurrent-run integration test. |
| NFR-REL-05 | Missed-run recovery. | If the scheduler does not run for a period (deploy, restart), all due triggers are processed on the next run. | State-based query design (`… <= now AND notified… = null`). Test by pausing the scheduler. |
| NFR-REL-06 | Graceful shutdown. | On `SIGTERM`, the API stops accepting connections, finishes in-flight requests (≤ 10 s), stops the scheduler and closes the DB connection. 0 failed requests during a Render deploy. | Deploy under synthetic load in staging. |
| NFR-REL-07 | Startup resilience. | Database connection is retried with exponential backoff (5 attempts, max 30 s). The process exits non-zero if all attempts fail, so Render restarts it. | Integration test with an unreachable DB URI. |
| NFR-REL-08 | Fail-fast configuration. | Invalid or missing environment variables abort startup with a readable message. | Unit test of the env schema. |

---

## 7. Accessibility

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-A11Y-01 | Conformance level. | WCAG 2.2 Level AA in **both** Light and Dark themes. | axe-core in Playwright: 0 serious or critical violations on all routes in both themes. Manual audit in Phase 08. |
| NFR-A11Y-02 | Keyboard operability. | 100 % of features usable with keyboard only. Logical focus order. No keyboard traps. Modals trap and restore focus. | Manual keyboard walkthrough of all routes. |
| NFR-A11Y-03 | Visible focus. | Focus indicator ≥ 2 px with ≥ 3:1 contrast against adjacent colours. | Visual check in both themes. |
| NFR-A11Y-04 | Contrast. | Text ≥ 4.5:1 (large text ≥ 3:1). UI components and chart marks ≥ 3:1. Category colour chips choose their foreground automatically. | Automated contrast check on design tokens. axe. |
| NFR-A11Y-05 | Semantics. | Landmarks (`header`, `nav`, `main`), one `h1` per page, labelled form controls, errors linked via `aria-describedby`, `aria-invalid` on invalid fields. | axe plus code review. |
| NFR-A11Y-06 | Live updates. | Toasts and new-notification announcements use `aria-live="polite"`. Errors use `role="alert"`. | Screen reader test (NVDA on Windows, VoiceOver on macOS/iOS) for key flows. |
| NFR-A11Y-07 | Non-colour cues. | Priority, status and overdue states always combine colour with an icon and/or text. | Design review. |
| NFR-A11Y-08 | Charts. | Every chart has a text summary and a "View as table" alternative. | Manual check. |
| NFR-A11Y-09 | Motion. | `prefers-reduced-motion: reduce` disables non-essential animation. | Manual check. |
| NFR-A11Y-10 | Target size. | Interactive targets ≥ 24 × 24 CSS px (WCAG 2.5.8). Primary touch targets ≥ 44 × 44 px on mobile. | Visual review at 360 px width. |

---

## 8. Responsiveness

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-RESP-01 | Supported viewport widths. | 320 px to 2560 px, with no horizontal scrolling at 320 px (WCAG 1.4.10 Reflow). | Playwright screenshots at 320, 375, 768, 1024, 1440, 1920 px. |
| NFR-RESP-02 | Breakpoints. | Tailwind defaults: `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536. Mobile-first styles. | Code review. |
| NFR-RESP-03 | Navigation. | Sidebar is persistent at ≥ `lg`, collapsible at `md`, and an off-canvas drawer below `md`. | Visual test. |
| NFR-RESP-04 | Data-dense views. | Tables (admin users) become card lists below `md`. The calendar month view becomes an agenda list below `sm`. Charts resize fluidly. | Visual test. |
| NFR-RESP-05 | Text resize. | Layout remains usable at 200 % browser zoom. | Manual check. |

---

## 9. Data Privacy

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-PRIV-01 | Workspace confidentiality. | Workspace content (tasks, projects, categories, notifications) is accessible only to its owner. Administrators see aggregate counts only. | Cross-tenant tests. Admin endpoint response review (no content fields). |
| NFR-PRIV-02 | Data minimisation. | Personal data collected: name, email, password hash, optional job title, bio, avatar and time zone. Session records store user agent and IP for security only. | Schema review. |
| NFR-PRIV-03 | Log hygiene. | 0 passwords, tokens, cookies, reset tokens or authorization headers in logs. Emails are not logged in request logs. | `pino` redaction config test. Log sampling review. |
| NFR-PRIV-04 | Retention. | Notifications: 90 days (TTL). Audit logs: 180 days (TTL). Revoked or expired sessions: removed at expiry (TTL). Password-reset tokens: 30 minutes. | TTL index tests. |
| NFR-PRIV-05 | Right of access. | Users can export all their data as JSON (FR-SET-09). The export completes in ≤ 10 s for 10,000 tasks. | Integration test with a seeded dataset. |
| NFR-PRIV-06 | Right to erasure. | Account deletion removes the user and all workspace data immediately (single transaction). Audit entries keep only the opaque user ID until their TTL. | Integration test verifying 0 documents remain for the user ID in owned collections. |
| NFR-PRIV-07 | Cookies. | Only strictly necessary cookies (authentication). No third-party tracking or analytics cookies in v1. Therefore no consent banner is required for v1. | Cookie inventory review. |
| NFR-PRIV-08 | Encryption. | In transit: TLS everywhere. At rest: Atlas storage encryption (enabled by default). | Atlas configuration review. |
| NFR-PRIV-09 | Transparency. | A privacy policy and terms of service page are published before public launch. | Release checklist (content is an open item; see the Phase 01 report). |

---

## 10. Usability

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-USE-01 | Time to first value. | A first-time user can register and create a task in ≤ 60 s. | Moderated test with 5 participants in Phase 08. |
| NFR-USE-02 | Efficiency. | Creating a task with only a title takes 1 field and 1 keystroke (Enter) from the dashboard, Today view and task list. Completing a task takes 1 click. | Design review. |
| NFR-USE-03 | Consistency. | One component library (buttons, inputs, dialogs, toasts) is used across all features. Destructive actions are styled consistently and always confirmed. | UI review. |
| NFR-USE-04 | Feedback. | Every mutation produces visible feedback (optimistic UI or toast) within 100 ms. Loading states longer than 300 ms show skeletons or spinners. | Manual check. |
| NFR-USE-05 | Recoverability. | Task completion can be undone within 5 s. Forms preserve input after server validation errors. | Playwright test. |
| NFR-USE-06 | Plain language. | Error messages say what happened and what to do next, without technical jargon or codes (the request reference is shown separately). | Copy review. |
| NFR-USE-07 | Keyboard shortcuts (guideline). | `N` new task, `/` focus search, `Esc` close dialogs. Shortcuts are listed in a help dialog (`?`). | Manual check. |
| NFR-USE-08 | Empty states. | Every list and chart has a designed empty state with a next-step action. | UI review. |

---

## 11. Availability

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-AVAIL-01 | API availability. | ≥ 99.5 % monthly (≤ ~3.6 h downtime/month), excluding announced maintenance. | External uptime monitor polling `GET /api/v1/health` every 1 min. |
| NFR-AVAIL-02 | Frontend availability. | ≥ 99.9 % monthly (static assets on the Vercel CDN). | Uptime monitor on `/`. |
| NFR-AVAIL-03 | No idle spin-down. | The production API runs on a Render instance type that does not spin down on inactivity. | Render plan review. |
| NFR-AVAIL-04 | Health check. | `GET /api/v1/health` responds in ≤ 200 ms and reports DB connectivity. Render health checks use it, so unhealthy instances are restarted automatically. | Render configuration review. |
| NFR-AVAIL-05 | Zero-downtime deploys. | Render deploys switch traffic only after the health check passes. | Deploy under load (NFR-REL-06). |
| NFR-AVAIL-06 | Maintenance mode. | Admins can enable maintenance mode, which returns `503 MAINTENANCE_MODE` to non-admins, without redeploying. | Integration test. |
| NFR-AVAIL-07 | Database availability. | Production uses an Atlas dedicated tier (M10+) replica set with automatic failover. | Atlas configuration review. |

---

## 12. Error Handling

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-ERR-01 | Consistent envelope. | 100 % of API errors use `{ success: false, error: { code, message, details?, requestId } }` with a correct HTTP status. | Contract tests per endpoint. |
| NFR-ERR-02 | Correlation. | Every response carries an `X-Request-Id` header. Every server log line for that request contains the same ID. The UI shows the ID as "Reference" on unexpected errors. | Integration test plus log review. |
| NFR-ERR-03 | Field-level validation. | Validation errors list each failing field (`details[].field`), and the UI shows them next to the field. | Integration and component tests. |
| NFR-ERR-04 | Client resilience. | A crash in one route renders a route-level error screen with Retry and Go to dashboard, without blanking the whole app. | Component test that throws inside a route. |
| NFR-ERR-05 | Network failures. | Offline state shows a persistent banner. Idempotent GET requests retry up to 2 times with backoff. Mutations are never auto-retried. | Playwright with network emulation. |
| NFR-ERR-06 | Server faults. | Unexpected errors are logged with stack trace and request ID at level `error`. The response is a generic `500 INTERNAL_ERROR`. Unhandled rejections and exceptions are logged, then trigger a graceful restart. | Integration test plus code review. |
| NFR-ERR-07 | Not found. | Unknown API routes return `404 ROUTE_NOT_FOUND`. Unknown frontend routes render a 404 page with navigation. | Tests. |

---

## 13. Compatibility

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-COMP-01 | Browsers. | The latest 2 major versions of Chrome, Edge, Firefox and Safari (macOS and iOS), plus Samsung Internet. | Playwright on Chromium, Firefox and WebKit. Manual iOS Safari test. |
| NFR-COMP-02 | Runtime. | Node.js current Active LTS line on Render, pinned via `engines`. MongoDB server ≥ 7.0 on Atlas. | Config review. |

---

## 14. Observability

| ID | Requirement | Target / metric | Verification |
|---|---|---|---|
| NFR-OBS-01 | Structured logs. | JSON logs (pino) with timestamp, level, request ID, user ID (when authenticated), method, route, status and duration. | Log review. |
| NFR-OBS-02 | Uptime monitoring. | External monitor with alerting to the maintainer within 5 minutes of an outage. | Monitor configuration (tool selection is an open item). |
| NFR-OBS-03 | Error tracking (should). | Frontend and backend exceptions are reported to an error-tracking service with release tags. | Tool selection is an open item. |
| NFR-OBS-04 | Audit trail. | Security and admin events are written to `audit_logs` (see [DATABASE-DESIGN.md §4.7](DATABASE-DESIGN.md#47-audit_logs-supporting)). | Integration tests per audited action. |

---

## 15. Dependencies on Hosting Tiers

Several targets require paid tiers. They are listed here so that cost decisions are made consciously.

| Target | Requirement | Free tier limitation |
|---|---|---|
| NFR-AVAIL-03, NFR-REL-05 timeliness | Render paid instance | Free web services spin down after about 15 minutes idle. The first request then waits for a cold start of up to about a minute, and the in-process scheduler does not run while asleep. |
| NFR-REL-01, NFR-REL-02, NFR-AVAIL-07 | Atlas M10+ | M0 has no Cloud Backup, a 512 MB storage cap and shared resources. |
| NFR-SCAL capacity plan | Atlas tier sized to ~3 GB in year 1 | M0 storage is insufficient beyond early adoption. |
