# My Todo — Phase 02 Report: UI/UX Design System & Frontend Foundation

| Attribute | Value |
|---|---|
| Phase | 02 — UI/UX Design System & Frontend Foundation |
| Date | 2026-11-26 |
| Status | **Complete.** The frontend runs on mock data. No backend, real auth, API integration or deployment. |

---

## 1. Inspection Findings (Start of Phase)

- `CLAUDE.md` **does not exist** in the project. None was created, because it is not part of this phase's scope.
- `docs/PHASE-01-REPORT.md` was missing at the start of Phase 02: the Phase 01 Mermaid verification was still pending. It was completed first, with all 28 diagrams parsing on the official parser.
- No `frontend/` directory or package manager existed. **npm** was used, as assumed by the Phase 01 docs.

## 2. Frontend Architecture Implemented

The structure follows [FRONTEND-ARCHITECTURE.md](FRONTEND-ARCHITECTURE.md), which is feature-based, rather than the brief's suggested layout. The brief allowed adapting to the established architecture. See [frontend/README.md](../frontend/README.md).

| Concern | Implementation |
|---|---|
| Routing | React Router data router (`createBrowserRouter`). Every page is a lazy chunk. Route-level error boundary. 404 page. |
| Guards | `RequireAuth` (redirects to `/login?redirect=…`), `RequireGuest`, `RequireRole("admin")` (403 page), landing redirect for signed-in users. Explicit sign-out lands on plain `/login`. |
| State | Redux Toolkit slices: `auth` (demo session), `settings` (theme and preferences), `ui`, `toasts`, `workspace` (load status), `tasks`, `projects`, `categories`, `notifications`, `admin`. Cross-slice cascades follow the business rules (category delete un-assigns tasks; project delete un-assigns or deletes tasks; task delete removes its notifications). |
| URL state | Task search, filters and sort (`q`, `status`, `priority`, `categoryId`, `projectId`, `due`, `sort`), calendar view and date, analytics granularity, settings tab. |
| Mock layer | `src/mock/*` generates data relative to today. `src/services/mockApi.js` simulates latency, so loading skeletons are real. |
| Persistence | Only theme, accent, preferences and the demo session, in `localStorage`. Workspace data resets on reload, as clearly labelled in the UI. |

## 3. Design System

| Area | Definition |
|---|---|
| Colour tokens | background, foreground, card, popover, primary (+ foreground, text, soft), secondary, muted, accent, border, input, ring, destructive, success, warning (each with text and soft variants), sidebar (+ foreground, border, accent), priority low/medium/high/urgent, chart series. Defined in OKLCH for light (`:root`) and dark (`.dark`). |
| Accent | 6 selectable accents (indigo default, blue, emerald, rose, amber, violet) via `data-accent`. |
| Typography | `text-display`, `text-page-title`, `text-section-title`, `text-body`, `text-small`, `text-label`, `text-overline`, `text-stat` (tabular numbers). System UI font stack (no web-font download). |
| Spacing, radius, shadows | Tailwind 4px spacing scale. Radius sm 6 / md 8 / lg 10 / xl 14 / 2xl 18 px. Four elevation levels per theme. |
| Brand | "MY TODO" wordmark plus a rounded-square check mark (`LogoMark`, also the favicon). Tagline "Plan smarter. Get things done." |
| Charts | Series and priority palettes **validated with the dataviz palette validator** in both themes (all hard gates pass; light-mode contrast relief via direct labels and table views). |

## 4. Components Created

**UI primitives** (`components/ui`): Button and ButtonLink, Field (label, hint and error wiring), Input, Textarea, Select, Checkbox, Switch, Dialog (native `<dialog>`, bottom sheet on mobile), DropdownMenu (keyboard navigable), Badge, ColorChip, Tooltip, Card (+ Header, Content, Footer), Table, Tabs, Avatar, Progress, Spinner, Skeleton, EmptyState, SegmentedControl, Toaster (aria-live, Undo actions).

**Common and layout:** Logo, ThemeToggle, ThemePicker, PageHeader (breadcrumbs, document title), StatCard, Priority, Status and ProjectStatus badges, ConfirmDialog (typed confirmation, choices), ColorPicker, CategoryIcon, Sidebar (expanded, icon rail, drawer), Topbar, NotificationMenu, UserMenu, MobileDrawer, MobileTabBar, ChartCard plus 5 chart components.

**Feature components:** TaskItem, TaskList, TaskFormDialog, TaskFilters, QuickAdd, ProjectCard, ProjectFormDialog, DeleteProjectDialog, PasswordChangeForm, calendar Month, Week, Day and Agenda views.

## 5. Pages and Routes

| Public | App | Admin |
|---|---|---|
| `/` Landing · `/login` · `/register` · `/forgot-password` · `/reset-password` | `/dashboard` · `/tasks` · `/tasks/:id` · `/today` · `/upcoming` · `/completed` · `/calendar` · `/projects` · `/projects/:id` · `/categories` · `/analytics` · `/profile` · `/settings` | `/admin` · `/admin/users` · `/admin/settings` · `/admin/activity` |

Plus a `*` 404 page. `/reset-password` and `/admin/activity` come from the Phase 01 route plan.

## 6. Features Working (Frontend State)

Routing and sidebar navigation · theme toggle (Light, Dark, System) with persistence and no flash on load · search (debounced, URL-synced) · task CRUD with validation · complete and reopen with Undo · subtasks · tags · filters (status, priority, category, project, due presets) and sorting · project CRUD with delete strategy and live progress · category CRUD with case-insensitive uniqueness · calendar month, week and day (agenda on phones), navigation, today indicator, create from a date · notification centre (badge, read and unread, mark all, delete, clear read) · dashboard and analytics charts with table views · profile edit and avatar preview · password-change validation · settings (appearance, account sessions, notification preferences, date and week preferences, data export as JSON, account deletion) · admin stats, user management with suspend and activate guardrails, activity log, platform settings (announcement banner appears in the app) · keyboard shortcuts `N` (new task) and `/` (search) · loading skeletons and empty states.

## 7. Dark/Light Mode and Responsive Status

- **Themes:** every surface uses semantic tokens.
  - An inline script applies the saved theme, or the system theme when none is saved, before first paint.
  - Charts re-read their colours when the `<html>` class changes, which was verified in both directions without reload.
- **Responsive:**
  - Persistent sidebar at ≥ 1024 px, icon rail on tablets (768–1023 px), drawer plus bottom tab bar on phones.
  - Bottom-sheet dialogs on phones. Admin table becomes cards on phones. Month calendar becomes an agenda on phones.

## 8. Dependencies Installed (`frontend/`)

| Runtime | Dev |
|---|---|
| react, react-dom 19.3 · react-router-dom 7.18 · @reduxjs/toolkit 2.15 · react-redux 9.3 · lucide-react 1.81 · recharts 3.11 | vite 8.4 · @vitejs/plugin-react 6.3 · tailwindcss and @tailwindcss/vite 4.3 · eslint 10 + @eslint/js, eslint-plugin-react-hooks, eslint-plugin-react-refresh, globals |

There is no date library, form library or class-merging library. Small helpers in `src/lib` cover these needs. Axios, Zod (frontend) and RTK Query are deferred until there is an API to call. `npm audit`: **0 vulnerabilities**.

## 9. Tests Executed

| Test | Result |
|---|---|
| `vite build` | ✅ Succeeds, no warnings. Initial JS ≈ 115 KB gzip. Recharts isolated in a lazy chunk (≈ 138 KB gzip). |
| `eslint . --max-warnings=0` | ✅ 87 files, 0 errors, 0 warnings |
| End-to-end, real Microsoft Edge via playwright-core (temp folder, not a project dependency) against the **dev server** | ✅ **73/73 checks**, **0 console errors** |
| Same suite against the **production build** (`vite preview`) | ✅ **73/73 checks**, **0 console errors** |

The E2E suite covered:
- every route (renders an h1, no error boundary, no horizontal overflow);
- landing, login, register and forgot-password validation; show/hide password;
- guard redirects; 403 for non-admins; 404;
- task CRUD, complete with Undo, search, filters, sort and status tabs;
- quick add; reopen from Completed;
- project and category CRUD, including duplicate-name validation;
- calendar views, navigation and create-from-date;
- notifications; settings persistence; profile validation;
- admin suspend validation and guardrails; announcement banner;
- theme persistence, system preference, and chart colours in both themes;
- keyboard shortcuts;
- phone (375 px) overflow on 9 pages, drawer, tab bar, bottom-sheet dialog, agenda calendar;
- tablet icon rail; sign-out.

Screenshots of key pages in both themes and at phone and tablet sizes were reviewed visually.

## 10. Errors Discovered and Fixed

1. **Charts lagged one theme behind.** CSS variables were read during render, before the theme class changed. Charts now subscribe to `<html>` class changes.
2. **Calendar lost rapid navigation clicks.** Updates went through React Router's `setSearchParams` updater, which can read stale params while a transition is pending. View and date now live in React state mirrored to the URL. A regression test was added.
3. **Desktop-only buttons showed on phones.** `hidden sm:inline-flex` conflicted with the Button's base `inline-flex`. Replaced with `max-sm:hidden`. A regression test was added.
4. **Explicit sign-out landed on `/login?redirect=…`.** Fixed so only unexpected session loss keeps the redirect.
5. Truncated priority select in quick add (widened).
6. Nested link in the auth layout header (removed).
7. Landing page claimed the product was "free" (no pricing decision exists). Removed.
8. Analytics granularity switch re-rendered all 7 charts. Charts are now memoised (~470 → ~400 ms including click overhead, production build).

## 11. Remaining Incomplete Items (Honest List)

| Item | Status |
|---|---|
| Backend, real authentication, persistence, API integration | **Not implemented** (out of scope). All "auth" is a local demo session. |
| Workspace data persistence | Resets on page reload (intentional; labelled in the UI). |
| Task reminders (`reminderAt`) | Not in the task form yet. Notifications are static sample data, with no scheduler. |
| Avatar upload | Local preview only, stored in the demo session. No upload. |
| Password change, forgot and reset password, sessions, maintenance mode | UI and validation only. Nothing is changed server-side. Maintenance mode is not enforced. |
| Analytics history | Trend charts use deterministic sample history. Distributions and counters use live task state. |
| Week view | Lists all-day and scheduled items per day, not an hour-by-hour grid. |
| Analytics granularity switch | ~270 ms render in production (excluding click overhead), above the 200 ms INP target (NFR-PERF-05). Formal Lighthouse/INP measurement belongs to the quality phase. |
| Performance and accessibility audits | No Lighthouse or axe audit was run in this phase. Semantics, labels, focus handling and keyboard support were implemented and partly exercised by E2E, but a WCAG audit is still pending. |
| Automated tests in the repo | The E2E suite lives in a temporary folder. Adding Vitest and Playwright to the project needs approval (decision D-04). |

## 12. Documentation Changes

- `settings.dateFormat` (`medium` \| `dmy` \| `mdy` \| `iso`) was added to [DATABASE-DESIGN.md](DATABASE-DESIGN.md) and [API-SPECIFICATION.md](API-SPECIFICATION.md). The brief requires a date-format preference that Phase 01 did not define.
- The roadmap in [PROJECT-OVERVIEW.md](PROJECT-OVERVIEW.md) was updated to reflect the actual Phase 02 scope.

## 13. Confirmations

- **No TypeScript:** 0 `.ts`/`.tsx`/`tsconfig*.json` files in the project. All source is `.js`/`.jsx`.
- **No false backend claims:** every mock interaction is labelled in the UI ("Demo mode") and in this report. No backend, database, real authentication, API integration or deployment was implemented.
- Phase 02 stops here. Phase 03 starts only on explicit instruction.
