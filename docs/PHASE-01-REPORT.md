# My Todo — Phase 01 Report: Requirements & System Architecture

| Attribute | Value |
|---|---|
| Document | PHASE-01-REPORT.md |
| Phase | 01 — Requirements & System Architecture |
| Date | 2026-11-26 |
| Status | **Complete.** Documentation only. No application code was created. |

---

## 1. Phase Objectives

1. Analyse and document the functional and non-functional requirements for My Todo.
2. Define the overall system, frontend, backend and security architecture for a production deployment (Vercel, Render, MongoDB Atlas).
3. Design the MongoDB schemas, including multi-user ownership and data isolation.
4. Specify the complete `/api/v1` REST contract.
5. Plan frontend routing and access control.
6. Verify consistency across all documents and record the open decisions.

---

## 2. Documents Created

| # | File | Lines (approx.) | Content |
|---|---|---:|---|
| 1 | `PROJECT-OVERVIEW.md` | 300 | Vision, goals, personas, scope, roles, stack (+ proposed supporting libraries), glossary, roadmap, assumptions, risks |
| 2 | `FUNCTIONAL-REQUIREMENTS.md` | 335 | Permission matrix, 16 business rules, 132 requirements with acceptance criteria, status lifecycles |
| 3 | `NON-FUNCTIONAL-REQUIREMENTS.md` | 230 | 98 measurable NFRs across 13 quality areas, capacity plan, hosting-tier dependencies |
| 4 | `SYSTEM-ARCHITECTURE.md` | 380 | Style, principles, containers, communication, DB interaction, auth overview, deployment topologies, scheduler, 13 ADRs, risks |
| 5 | `DATABASE-DESIGN.md` | 610 | 8 collections (5 core + 3 supporting), fields, defaults, validation, indexes, ownership, isolation layers, cascades, retention, capacity |
| 6 | `API-SPECIFICATION.md` | 1460 | Conventions, error catalogue, rate limits, resource representations, 62 endpoints |
| 7 | `FRONTEND-ARCHITECTURE.md` | 610 | Structure, bootstrap, route table and guards, layouts, components, state, API layer, auth state, theming |
| 8 | `BACKEND-ARCHITECTURE.md` | 525 | Structure, layers, middleware pipeline, services, models, validators, config, error handling, scheduler, logging, testing |
| 9 | `SECURITY-ARCHITECTURE.md` | 535 | Threat model, bcrypt, JWT, cookies, rotation, CSRF, RBAC, ownership, validation, injection, rate limits, CORS, headers, secrets, residual risks |
| 10 | `PHASE-01-REPORT.md` | — | This report |

---

## 3. Functional Requirements Defined

| Module | Must | Should | Total |
|---|:---:|:---:|:---:|
| Authentication | 14 | 2 | 16 |
| Dashboard | 6 | 1 | 7 |
| Task Management | 18 | 1 | 19 |
| Categories | 6 | 1 | 7 |
| Projects | 9 | 2 | 11 |
| Calendar | 6 | 2 | 8 |
| Notifications | 8 | 4 | 12 |
| Productivity Analytics | 9 | 1 | 10 |
| Search & Filtering | 12 | 1 | 13 |
| User Profile | 5 | 1 | 6 |
| Settings | 8 | 4 | 12 |
| Admin Dashboard | 11 | 0 | 11 |
| **Total** | **112** | **20** | **132** |

These counts were computed by script from the requirement tables and match the summary table in the functional requirements document.

---

## 4. Architecture Decisions

| ADR | Decision |
|---|---|
| ADR-01 | Modular monolith backend (Express 5), feature-layered: routes → controllers → services → models. |
| ADR-02 | JavaScript only. Runtime validation with Zod, plus JSDoc. |
| ADR-03 | 15-minute JWT access token and rotating opaque refresh token, both in HTTP-only cookies. `tokenVersion` for immediate revocation. |
| ADR-04 | Same-site topology: custom domain (`app.` / `api.`) for production, Vercel rewrite proxy for previews. Cross-site `*.vercel.app` → `*.onrender.com` is not supported. |
| ADR-05 | RTK Query over an Axios base query for server state. Redux slices for client state. |
| ADR-06 | In-process, state-based, idempotent notification scheduler (60 s). |
| ADR-07 | Unread-count polling (60 s) instead of WebSockets in v1. |
| ADR-08 | Derived values (overdue, progress, counters) computed at read time. |
| ADR-09 | Owner-scoped queries plus a Mongoose ownership-guard plugin plus a cross-tenant test suite. |
| ADR-10 | Escaped, case-insensitive regex search scoped by owner. Atlas Search is the upgrade path. |
| ADR-11 | UTC instants plus a per-user IANA time zone. All-day due dates are stored as end of local day. |
| ADR-12 | Express 5 (native async errors, simple query parser). |
| ADR-13 | Hard deletes with confirmation (no trash) in v1. |

---

## 5. Database Collections

| Collection | Kind | Ownership field |
|---|---|---|
| `users` | Core | — (self) |
| `tasks` (embedded subtasks and tags) | Core | `owner` |
| `categories` | Core | `owner` |
| `projects` | Core | `owner` |
| `notifications` | Core | `owner` |
| `sessions` | Supporting (refresh-token sessions) | `user` |
| `audit_logs` | Supporting (activity monitoring) | system |
| `platform_settings` | Supporting (singleton) | system |

The three supporting collections were added because the requirements need them: session management, platform activity monitoring and platform settings.

---

## 6. API Modules

| Module | Endpoints |
|---|:---:|
| System | 2 |
| Auth | 8 |
| Users | 11 |
| Tasks | 12 |
| Categories | 5 |
| Projects | 5 |
| Calendar | 2 |
| Notifications | 6 |
| Analytics | 4 |
| Admin | 7 |
| **Total** | **62** |

---

## 7. Security Strategy (Summary)

- **Passwords:** bcrypt cost 12, 72-byte cap, timing equalisation.
- **Tokens:** HS256 JWT with pinned algorithm, issuer and audience, and a DB user check on every request.
- **Cookies:** HttpOnly, Secure, SameSite (`Lax` access, `Strict` refresh), path scoping.
- **Refresh tokens:** rotation with 10 s grace and reuse detection.
- **CSRF:** SameSite, Origin verification, JSON-only bodies.
- **Authorization:** RBAC with the role read from the DB. Admin guardrails (no self or admin suspension, last admin protected).
- **Isolation:** four-layer ownership enforcement with 404-on-foreign-resource.
- **Input:** strict Zod schemas, operator-key rejection, escaped search.
- **Brute force:** rate limits (global, login, register, reset), plus per-account **and** per-email lockout so lockout behaviour cannot be used to enumerate accounts.
- **Headers and transport:** exact-match CORS allowlist, Helmet and CSP headers.
- **Secrets and errors:** Zod-validated secrets, generic error responses, log redaction.
- **Accountability:** audit log with 180-day retention.
- **Residual risks:** RR-01 to RR-08 (e.g. no MFA in v1).

---

## 8. Traceability Matrix

| Module | Requirements | Collections | API endpoints | Frontend routes |
|---|---|---|---|---|
| Authentication | FR-AUTH-01…16 | users, sessions, audit_logs, platform_settings, notifications | `/auth/*` (8), `GET /users/me` | `/login`, `/register`, `/forgot-password`, `/reset-password` |
| Dashboard | FR-DASH-01…07 | tasks, projects | `/analytics/overview`, `/analytics/productivity`, `GET /tasks?view=today`, `/calendar/upcoming`, `POST /tasks` | `/dashboard` |
| Task Management | FR-TASK-01…19 | tasks, categories, projects, notifications | `/tasks/**` (12) | `/tasks`, `/tasks/:id`, `/today`, `/upcoming`, `/completed` |
| Categories | FR-CAT-01…07 | categories, tasks | `/categories/**` (5) | `/categories` |
| Projects | FR-PROJ-01…11 | projects, tasks, notifications | `/projects/**` (5), `GET /tasks?projectId=` | `/projects`, `/projects/:id` |
| Calendar | FR-CAL-01…08 | tasks, projects, categories | `/calendar`, `/calendar/upcoming` | `/calendar` |
| Notifications | FR-NOTIF-01…12 | notifications, tasks, projects, users (preferences) | `/notifications/**` (6) + scheduler | Notification panel (all app pages) |
| Analytics | FR-ANLY-01…10 | tasks, categories, projects | `/analytics/**` (4) | `/analytics` |
| Search & Filtering | FR-SRCH-01…13 | tasks | `GET /tasks` (q, filters, sort), `GET /tasks/tags` | `/tasks` and smart lists |
| User Profile | FR-PROF-01…06 | users, sessions | `/users/me`, `/users/me/password`, `/users/me/avatar` | `/profile` |
| Settings | FR-SET-01…12 | users, sessions, all owned (export, delete) | `/users/me/settings`, `/users/me/sessions`, `/users/me/export`, `DELETE /users/me`, `/auth/logout-all` | `/settings` |
| Admin | FR-ADM-01…11 | users, sessions, audit_logs, platform_settings, counts from owned collections | `/admin/**` (7), `/platform/public-settings` | `/admin`, `/admin/users`, `/admin/settings`, `/admin/activity` |

---

## 9. Diagrams and Verification Results

### 9.1 Diagram Inventory

28 Mermaid diagrams in total:

| Document | Count | Types |
|---|:---:|---|
| PROJECT-OVERVIEW | 1 | Context flowchart |
| FUNCTIONAL-REQUIREMENTS | 3 | Task and project state diagrams, first-use journey |
| SYSTEM-ARCHITECTURE | 6 | Container, request lifecycle (sequence), auth overview (sequence), deployment, CI/CD, scheduler |
| DATABASE-DESIGN | 2 | ER diagram, isolation layers |
| FRONTEND-ARCHITECTURE | 7 | Bootstrap sequence, route tree, guard decisions, component layers, refresh sequence, auth state machine, theme flow |
| BACKEND-ARCHITECTURE | 4 | Layers, lifecycle sequence, middleware pipeline, error flow |
| SECURITY-ARCHITECTURE | 5 | Trust boundaries, login, refresh rotation, ownership check, password reset |

### 9.2 Verification Checklist

| # | Check | Result | How it was verified |
|---|---|:---:|---|
| 1 | All 10 documentation files exist | ✅ | Directory listing |
| 2 | Documents are complete (no placeholders) | ✅ | Script scan for TODO/TBD/FIXME/Lorem/XXX found none. Manual review. |
| 3 | DB schemas consistent with functional requirements | ✅ | Manual review against every module (traceability matrix §8). Script check that enum values appear in both the DB and API docs. |
| 4 | API endpoints consistent with DB design | ✅ | Manual field-by-field review. Endpoint index (62) matches the 62 detailed sections by method and path (script). Endpoint-to-collection table in API §15. |
| 5 | Multi-user ownership and isolation addressed | ✅ | DATABASE-DESIGN §5, SECURITY §9, BACKEND §8.1, cross-tenant test plan |
| 6 | Admin and User permissions clearly defined | ✅ | FR §2 matrix, SECURITY §8.3 API-level matrix, admin guardrails |
| 7 | Architecture uses JavaScript and MERN exclusively | ✅ | Every TypeScript mention is a prohibition or a CI guard (script listing) |
| 8 | Dark and Light mode documented | ✅ | FR-SET-01…04, FRONTEND §10, NFR-A11Y-01/04 |
| 9 | Mermaid diagrams syntactically correct | ✅ | **All 28 parsed with the official `mermaid` 11.17.2 parser (`mermaid.parse`), 0 failures.** The parser was installed in a temporary folder outside the project. |
| 10 | No application source code created | ✅ | Workspace listing: only `docs/*.md`. 0 `.js`/`.jsx`/`.ts`/`.json`/`.css`/`.html` files. |
| 11 | Missing requirements and unresolved decisions identified | ✅ | §10 |
| — | Cross-document links and anchors | ✅ | Script check of every relative link and anchor (GitHub slug rules) |
| — | FR counts match the summary table | ✅ | Script |

### 9.3 Issues Found and Corrected During Verification

1. **Account-enumeration gap.** The lockout design only locked existing accounts. Added a per-email failure limiter that treats unknown emails identically (SECURITY §12, API §2.13, BACKEND §8.2).
2. **Notification timing inconsistency.** A 5-minute scheduler conflicted with the 2-minute delivery target. The scheduler now runs every 60 s.
3. **Session "location"** would have required a GeoIP database. Replaced with a masked IP.
4. An example timestamp did not match the example time zone. Corrected.
5. The notification `type` values were missing from the API spec. Added.
6. `JWT_ACCESS_SECRET_PREVIOUS` was missing from the backend env table. Added.
7. Ambiguous refresh-cookie lifetime wording. Clarified (session cookie vs 30-day Remember me).

### 9.4 Verification Limitations

- Diagrams were parsed for syntax, not visually inspected for layout.
- Semantic consistency was checked by manual review plus targeted scripts. There is no implementation yet, so the NFR targets are **targets** and have not been measured.
- Anchor checks follow GitHub's slug rules. Other Markdown renderers may generate different anchors.

---

## 10. Unresolved Issues and Open Decisions

### 10.1 Decisions Required

| ID | Decision | Blocks | Recommendation |
|---|---|---|---|
| D-01 | Production domain (same-site topology A) | Production deployment | Buy a domain. Use `app.` and `api.` subdomains. Previews use the Vercel rewrite meanwhile. |
| D-02 | Transactional email provider | Forgot/reset password | Choose a provider with a free tier and SMTP or HTTP API. Keep it behind the `email.service` adapter. |
| D-03 | Avatar storage provider and image processing | FR-PROF-05 avatar upload | An object store or image CDN with transformation support. The initials fallback works without it. |
| D-04 | Approval of the proposed supporting libraries (PROJECT-OVERVIEW §6.2) | Implementation phases | Approve as listed, or strike items. |
| D-05 | Hosting tiers and budget (Render paid instance, Atlas M10) | Availability, backup and scheduler NFRs in production | Free tiers for development only. |
| D-06 | Uptime monitoring and error-tracking tools | NFR-OBS-02/03 | Choose before launch. |
| D-07 | Privacy policy, terms of service, data-residency region | Public launch (NFR-PRIV-09) | Pick the Atlas/Render region near the target users. Draft the legal pages. |
| D-08 | Confirm deferral of MFA for admins and email verification | Security posture (RR-01, RR-02) | Defer, with admin MFA as the top post-v1 item. |

### 10.2 Interpretations Made (Please Confirm)

1. "Pending" means status `todo`. "Open" means `todo` + `in_progress`.
2. Admins also have a personal workspace. Admins cannot suspend other admins. The admin role is granted only via a seed script in v1.
3. Admins may temporarily close registration (abuse control). This is not an approval step.
4. "Privacy settings" means data export, account deletion and session management. No stored privacy flags exist because data is never shared.
5. Notifications are in-app only (no email or push) and are delivered by polling.
6. Email change, recurring tasks, attachments, sharing and trash are out of scope for v1.
7. Route `/admin/activity` and three supporting collections were added to satisfy the stated admin and session requirements.

---

## 11. Scope Compliance

- Created only `docs/` and the 10 documents. No frontend or backend code, models, routes, dependencies or configuration were created in the project.
- Verification tooling (Mermaid parser, link and consistency scripts) ran from a temporary folder outside the project.
- Phase 01 stopped here. Phase 02 starts only on explicit instruction.
