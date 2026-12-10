# My Todo — Project Overview

| Attribute | Value |
|---|---|
| Document | PROJECT-OVERVIEW.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Phase | 01 — Requirements & System Architecture |
| Status | Baseline for review |
| Related | [FUNCTIONAL-REQUIREMENTS.md](FUNCTIONAL-REQUIREMENTS.md), [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md), [PHASE-01-REPORT.md](PHASE-01-REPORT.md) |

---

## 1. Executive Summary

**My Todo** is a multi-user task management SaaS platform. Anyone can create an account and start working right away. Each account gets a private workspace containing tasks, subtasks, projects, categories, a calendar, notifications and productivity analytics. Administrators get a separate dashboard. From it they monitor the platform, manage account status (activate or suspend) and configure platform-wide settings. Administrators **cannot** read users' personal content.

The product is built as a **MERN** application written **only in JavaScript**:

- a React single-page application (SPA) hosted on Vercel,
- a Node.js/Express REST API hosted on Render,
- a MongoDB Atlas database.

The system is designed for real production deployment. That means secure cookie-based authentication, server-enforced data isolation, measurable non-functional targets, and documented operational decisions.

---

## 2. Vision and Goals

### 2.1 Vision

> Give individuals one calm, fast and trustworthy place to plan their day, organise their work into projects, and see their own progress over time.

### 2.2 Product Goals

| # | Goal | Success indicator (first 6 months after launch) |
|---|---|---|
| G1 | Instant onboarding | A new user can register and create a first task in under 60 seconds, with no administrator approval. |
| G2 | Reliable personal organisation | Tasks, projects and categories are never visible to, or modifiable by, another user (zero cross-tenant data incidents). |
| G3 | Daily usefulness | The Dashboard, Today and Upcoming views answer "what should I do now?" within one screen. |
| G4 | Insight | Users can see daily, weekly and monthly productivity trends from their own data. |
| G5 | Operability | Administrators can see platform health and act on abusive accounts without database access. |
| G6 | Production quality | The non-functional targets in [NON-FUNCTIONAL-REQUIREMENTS.md](NON-FUNCTIONAL-REQUIREMENTS.md) are met at release. |

### 2.3 Problem Statement

Simple to-do lists stop working as soon as a person juggles several areas of life or work at once. Full project-management suites are often team-oriented, heavy, and slow to start using. My Todo sits between the two. It is personal-first, with enough structure (projects, categories, priorities, due dates, reminders) and enough feedback (analytics, notifications) to support sustained productivity.

---

## 3. Target Users

| Persona | Description | Primary needs |
|---|---|---|
| **Student** | Manages coursework, exams and personal errands. | Due dates, calendar month view, reminders, categories per course. |
| **Professional** | Handles several work streams and personal tasks. | Projects with deadlines, priorities, Today view, quick capture. |
| **Freelancer** | Runs multiple client engagements. | One project per client, progress tracking, weekly analytics. |
| **Platform Administrator** | Operates the service. | User statistics, account suspension and activation, platform settings, activity monitoring. |

---

## 4. Scope

### 4.1 In Scope (Version 1)

| Module | Summary |
|---|---|
| Authentication | Self-service registration (immediate access), login, logout, logout from all devices, forgot/reset password, JWT in HTTP-only cookies, refresh-token rotation. |
| Dashboard | Task counters, today's tasks, upcoming deadlines, productivity overview, quick task creation. |
| Task Management | Full CRUD, complete/reopen, priority, status, due date, reminder, description, tags, subtasks, search, filter, sort. |
| Categories | CRUD, custom colours, assignment to tasks. |
| Projects | CRUD, task assignment, progress, deadlines, status lifecycle. |
| Calendar | Day, week and month views driven by due dates; navigation; upcoming deadlines. |
| Notifications | Due-soon, overdue, reminder, project-deadline and security notifications; notification centre; read/unread; delete. |
| Productivity Analytics | Daily/weekly/monthly productivity, completion statistics, status/category/project/priority distribution, charts. |
| Search & Filtering | Title/description search, multi-field filters, sorting, URL-persisted filter state. |
| User Profile | View/update profile, change password, avatar. |
| Settings | Light, Dark and System theme modes; accent colour; calendar and time preferences; notification preferences; account and privacy controls (sessions, data export, account deletion). |
| Admin Dashboard | Platform statistics, user management, activation/suspension, platform settings, activity log. |

### 4.2 Out of Scope (Version 1)

These items are excluded on purpose, to keep Version 1 shippable. The architecture does not block any of them later.

- Sharing tasks or projects between users, teams or workspaces.
- Real-time push (WebSockets/SSE). Notifications use polling in v1.
- Email or push delivery of task notifications. Email is used only for password reset and security messages.
- Recurring tasks, time tracking and file attachments on tasks.
- Social login (OAuth), two-factor authentication and email verification. Registration grants immediate access by requirement; see the open decisions in [PHASE-01-REPORT.md](PHASE-01-REPORT.md).
- Changing the account email address (requires a verification flow).
- Native mobile apps and offline mode. The web app is fully responsive.
- Localisation. The UI is English-only in v1, but dates and times follow the user's time zone.
- Super Admin provisioning through a protected seed script; there is no role assignment control in the UI.

---

## 5. User Roles (Summary)

| Role | How obtained | Capabilities | Cannot |
|---|---|---|---|
| **Guest** | Not authenticated | View landing page, register, log in, request password reset. | Access any workspace or admin route. |
| **User** | Self-registration (active immediately) | Full control of their **own** tasks, projects, categories, notifications, profile and settings. | Access another user's data or any admin capability. |
| **Admin** | Seed script or database-level promotion (no UI in v1) | Everything a User can do in their own workspace, **plus** admin dashboard, platform statistics, user list, activation/suspension of non-admin accounts, platform settings, activity log. | Read or modify other users' tasks, projects, categories or notifications; suspend themselves or other admins. |

The full permission matrix is in [FUNCTIONAL-REQUIREMENTS.md §2](FUNCTIONAL-REQUIREMENTS.md#2-actors-and-permission-matrix).

---

## 6. Technology Stack

> **Strict rule:** The whole project is written in **JavaScript (ES2022+, ES Modules)**. TypeScript, `.ts`/`.tsx` files, `tsconfig.json` and TypeScript-based configuration files are forbidden. React components use the `.jsx` extension. Configuration files use `.js`/`.json` (for example `vite.config.js`, `eslint.config.js`, `jsconfig.json`).

### 6.1 Mandated Stack

| Layer | Technology | Role in My Todo |
|---|---|---|
| Frontend | React | UI component model (function components and hooks). |
| Frontend | Vite | Dev server and production bundler (`vite.config.js`). |
| Frontend | JavaScript ES6+ | Only application language. |
| Frontend | Tailwind CSS | Utility-first styling; class-based dark mode; design tokens via CSS variables. |
| Frontend | Redux Toolkit | Global client state (auth, UI, theme) and server-state caching through RTK Query. |
| Frontend | React Router DOM | Client routing, nested layouts, route guards, lazy routes. |
| Frontend | Axios | HTTP client with cookie credentials, interceptors for silent token refresh and error normalisation. |
| Frontend | Lucide React | Icon set. |
| Frontend | Recharts | Analytics and dashboard charts. |
| Backend | Node.js | Runtime (current Active LTS line, pinned via `engines` in Phase 02). |
| Backend | Express.js | HTTP framework (Express 5, native async error propagation). |
| Backend | JavaScript ES Modules | `"type": "module"` in `package.json`. |
| Database | MongoDB (Atlas) | Primary data store. |
| Backend | Mongoose | Schemas, validation, indexes, middleware, transactions. |
| Backend | JWT | Short-lived access tokens. |
| Backend | bcrypt | Password hashing. |
| Backend | Zod | Request and environment validation. |
| Deployment | Vercel | Frontend static hosting and CDN. |
| Deployment | Render | Backend web service. |
| Deployment | MongoDB Atlas | Managed database (replica set). |

### 6.2 Proposed Supporting Libraries (require approval before Phase 02)

The mandated stack needs several small, standard libraries to be production-grade. They are **proposals**, listed with their purpose so they can be approved or rejected explicitly. See [PHASE-01-REPORT.md §10](PHASE-01-REPORT.md#10-unresolved-issues-and-open-decisions).

| Side | Library | Purpose |
|---|---|---|
| Backend | `jsonwebtoken` | Sign and verify JWTs (the concrete JWT implementation). |
| Backend | `cookie-parser` | Read HTTP-only auth cookies. |
| Backend | `helmet` | Secure HTTP response headers. |
| Backend | `cors` | Credentialed CORS with an origin allowlist. |
| Backend | `express-rate-limit` | Rate limiting and brute-force protection. |
| Backend | `pino`, `pino-http` | Structured JSON logging with secret redaction. |
| Backend | `multer` | Multipart parsing for avatar upload (memory storage, size-limited). |
| Backend | `nodemailer` (or a provider SDK) | Password-reset and security emails. |
| Both | `date-fns`, `@date-fns/tz` | Time-zone-aware date boundaries (today, week, month). |
| Frontend | `react-redux` | React bindings for Redux Toolkit. |
| Frontend | `@tailwindcss/vite` | Tailwind CSS v4 Vite integration. |
| Frontend | `zod` | Client-side form validation that mirrors server rules. |
| Dev | `vitest`, `supertest`, `mongodb-memory-server`, `@testing-library/react`, `jsdom`, `@playwright/test` | Unit, integration and end-to-end testing. |
| Dev | `eslint`, `prettier` | Linting and formatting (flat config `eslint.config.js`). |

Native Node.js features replace other common dependencies: `node --env-file` instead of `dotenv`, `node --watch` instead of `nodemon`, and `crypto.randomBytes`/`crypto.createHash` for tokens.

---

## 7. System Context

```mermaid
flowchart LR
    user["End User<br/>web browser"]
    admin["Administrator<br/>web browser"]
    subgraph platform["My Todo Platform"]
        spa["React SPA<br/>hosted on Vercel"]
        api["REST API /api/v1<br/>Express on Render"]
        db[("MongoDB Atlas")]
    end
    email["Transactional Email Provider<br/>to be selected"]
    storage["Avatar Object Storage<br/>to be selected"]
    user --> spa
    admin --> spa
    spa -->|HTTPS JSON with cookies| api
    api -->|TLS| db
    api -->|password reset mail| email
    api -->|avatar upload| storage
```

The detailed container, deployment and sequence diagrams are in [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md).

---

## 8. Repository Structure

The project is one repository with three top-level folders:

```text
my-todo/
├── frontend/   React + Vite SPA (JavaScript/JSX only)        — Phase 02+
├── backend/    Node.js + Express REST API (ES Modules)        — Phase 02+
└── docs/       Requirements, architecture and phase reports   — Phase 01
```

`frontend/` and `backend/` are independent npm projects with their own `package.json` and lockfile. They are deployed separately (Vercel and Render). No code is shared between them at build time. Shared constants such as enum values are documented in [DATABASE-DESIGN.md](DATABASE-DESIGN.md) and [API-SPECIFICATION.md](API-SPECIFICATION.md), and mirrored on each side.

---

## 9. Documentation Map

| # | Document | Purpose |
|---|---|---|
| 1 | [PROJECT-OVERVIEW.md](PROJECT-OVERVIEW.md) | Vision, scope, roles, stack, glossary, roadmap (this document). |
| 2 | [FUNCTIONAL-REQUIREMENTS.md](FUNCTIONAL-REQUIREMENTS.md) | Every functional requirement with ID, priority and acceptance criteria. |
| 3 | [NON-FUNCTIONAL-REQUIREMENTS.md](NON-FUNCTIONAL-REQUIREMENTS.md) | Measurable quality targets and how they are verified. |
| 4 | [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md) | Overall architecture, communication, deployment, ADRs. |
| 5 | [DATABASE-DESIGN.md](DATABASE-DESIGN.md) | MongoDB collections, fields, indexes, relationships, ownership and isolation. |
| 6 | [API-SPECIFICATION.md](API-SPECIFICATION.md) | REST contract for every `/api/v1` endpoint. |
| 7 | [FRONTEND-ARCHITECTURE.md](FRONTEND-ARCHITECTURE.md) | SPA structure, routing, state, API layer, auth state, theming. |
| 8 | [BACKEND-ARCHITECTURE.md](BACKEND-ARCHITECTURE.md) | Express layers, middleware, services, validation, jobs, errors. |
| 9 | [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md) | Authentication, authorization, isolation, hardening and threat model. |
| 10 | [PHASE-01-REPORT.md](PHASE-01-REPORT.md) | Phase summary, verification results and open decisions. |

---

## 10. Glossary

| Term | Definition |
|---|---|
| **Workspace** | The set of all personal resources (tasks, projects, categories, notifications, settings) owned by one user. Workspaces are never shared in v1. |
| **Owner** | The user whose `_id` is stored in a resource's `owner` field. Only the owner can read or modify the resource. |
| **Task** | A unit of work with a title and optional description, status, priority, due date, reminder, category, project, tags and subtasks. |
| **Subtask** | A checklist item embedded inside a task (title + completed flag). Subtasks have no due date or priority of their own. |
| **Status** | One of `todo`, `in_progress`, `completed`. |
| **Pending task** | A task with status `todo` (not started). Shown on the Dashboard as "Pending". |
| **Open task** | A task whose status is `todo` or `in_progress`. |
| **Overdue task** | An open task whose `dueDate` is earlier than the current instant. Overdue is **derived**, never stored as a status. |
| **Due today** | An open task whose `dueDate` falls between 00:00:00.000 and 23:59:59.999 of the current day in the user's time zone. |
| **Upcoming** | Open tasks (and project deadlines) due after today, within a configurable horizon (default 7 days). |
| **All-day task** | A task whose due date has no specific time. It is stored as 23:59:59.999 of the chosen day in the user's time zone, with `allDay: true`. |
| **Priority** | One of `low`, `medium`, `high`, `urgent`. |
| **Category** | A user-defined label with a colour (for example "Work", "Health"). A task has at most one category. |
| **Tag** | A free-form lowercase keyword. A task has 0–20 tags. |
| **Project** | A user-defined container for related tasks, with status, optional start date and deadline, and derived progress. |
| **Project progress** | `completed tasks ÷ total tasks` in the project, as a percentage. 0 tasks → 0 % (displayed as "No tasks yet"). |
| **Session** | One signed-in device or browser, represented server-side by a refresh-token record. |
| **Access token** | Short-lived (15 min) JWT in an HTTP-only cookie that authenticates API requests. |
| **Refresh token** | Long-lived (7 or 30 days) opaque random token in an HTTP-only cookie, used only to obtain new access tokens. Rotated on every use. |
| **Suspension** | Admin action that blocks an account's sign-in and immediately invalidates its sessions. Data is preserved. |
| **Audit log** | Append-only record of security-relevant and administrative events, used for platform activity monitoring. |

---

## 11. Proposed Delivery Roadmap

This roadmap is a **proposal** to guide planning. Each phase starts only on explicit instruction.

| Phase | Name | Main outputs |
|---|---|---|
| 01 | Requirements & System Architecture | This documentation set. |
| 02 | UI/UX design system & frontend foundation (**done**, see [PHASE-02-REPORT.md](PHASE-02-REPORT.md)) | Design tokens, light/dark themes, component library, responsive shell, every page with mock data and local CRUD. |
| 03+ | To be defined by the project owner | Likely: backend foundation and authentication, core and supporting APIs, replacing mock services with RTK Query over Axios. |
| 08 | Quality & hardening | Test completion, accessibility audit, performance budget, security review. |
| 09 | Deployment & launch | Vercel/Render/Atlas production setup, domain, monitoring, runbook. |

---

## 12. Assumptions and Constraints

### 12.1 Assumptions

1. Users access the product from modern evergreen browsers with JavaScript enabled.
2. Launch-year scale is up to 10,000 registered users and 1,000 daily active users (see [NON-FUNCTIONAL-REQUIREMENTS.md §4](NON-FUNCTIONAL-REQUIREMENTS.md#4-scalability)).
3. A custom domain will be available for production so that the frontend and API share one registrable domain (see [SYSTEM-ARCHITECTURE.md §9](SYSTEM-ARCHITECTURE.md#9-deployment-architecture)).
4. Paid tiers are used in production (a Render instance that does not spin down; Atlas M10 or higher for backups). Free tiers are acceptable for development only.
5. A transactional email provider will be selected before password reset is implemented.

### 12.2 Constraints

1. JavaScript only. No TypeScript anywhere.
2. The mandated technologies in §6.1 must be used. Additions follow the approval process in §6.2.
3. Frontend on Vercel, backend on Render, database on MongoDB Atlas.
4. Registration must never require administrator approval.
5. Data isolation must be enforced by the backend, not only by the UI.

---

## 13. Key Risks (Summary)

| Risk | Impact | Mitigation |
|---|---|---|
| Cross-site cookies blocked by browsers when frontend and API are on different public-suffix domains (`*.vercel.app` vs `*.onrender.com`). | Login fails in Safari/Firefox. | Same-site topology: custom domain subdomains, or a Vercel rewrite proxy. See ADR-04. |
| Render free tier spins down after inactivity, so cold starts and paused schedulers. | Slow first request; missed reminders. | Paid instance in production; scheduler queries are state-based, so missed runs catch up. |
| Atlas M0 has no automated backups and a 512 MB storage limit. | Data loss or outage on growth. | M10+ in production with cloud backups. |
| A developer forgets an owner filter in a new query. | Cross-tenant data leak. | Ownership-guard Mongoose plugin that rejects unscoped queries, plus cross-tenant integration test suite. |
| Missing email provider decision. | Forgot-password unusable. | Listed as a blocking open decision for the authentication phase. |

The full risk analysis is in [SYSTEM-ARCHITECTURE.md §13](SYSTEM-ARCHITECTURE.md#13-architecture-risks) and [SECURITY-ARCHITECTURE.md §20](SECURITY-ARCHITECTURE.md#20-residual-risks).
