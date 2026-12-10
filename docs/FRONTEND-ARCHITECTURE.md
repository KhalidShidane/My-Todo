# My Todo — Frontend Architecture

| Attribute | Value |
|---|---|
| Document | FRONTEND-ARCHITECTURE.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Stack | React · Vite · JavaScript (ES2022+, JSX) · Tailwind CSS · Redux Toolkit (incl. RTK Query) · React Router DOM · Axios · Lucide React · Recharts |
| Related | [API-SPECIFICATION.md](API-SPECIFICATION.md), [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md), [SECURITY-ARCHITECTURE.md](SECURITY-ARCHITECTURE.md) |

---

## 1. Overview

The frontend is a client-rendered single-page application built by Vite into static assets and served from Vercel's CDN. Its responsibilities:

- rendering every user and admin screen,
- client-side routing with authentication and role guards,
- caching server data and keeping it fresh after mutations,
- light/dark/system theming applied before first paint,
- accessible, responsive UI from 320 px phones to large desktops.

**JavaScript only.** Components are `.jsx`. Modules are `.js`. Configuration is `vite.config.js`, `eslint.config.js` and `jsconfig.json` (path aliases for editor tooling only). There are no `.ts`/`.tsx` files and no `tsconfig.json`.

---

## 2. Project Structure

Feature-based organisation. Each feature owns its pages, components, API endpoints and (if needed) slice.

```text
frontend/
├── index.html                    root HTML + inline theme bootstrap script (§10.3)
├── vite.config.js                React plugin, @tailwindcss/vite, '@' alias, dev proxy /api → :5000
├── eslint.config.js
├── jsconfig.json                 { "compilerOptions": { "baseUrl": ".", "paths": { "@/*": ["src/*"] } } }
├── vercel.json                   SPA fallback, security headers, optional /api rewrite
├── .env.example                  VITE_API_BASE_URL, VITE_APP_NAME
├── public/                       favicon, robots.txt, og image
└── src/
    ├── main.jsx                  createRoot, <Provider store>, <RouterProvider>
    ├── app/
    │   ├── store.js              configureStore: auth, ui, api reducers + middleware
    │   ├── router.jsx            createBrowserRouter route tree (§4)
    │   └── AppBootstrap.jsx      session restore + global listeners
    ├── api/
    │   ├── axiosClient.js        Axios instance + interceptors (§8)
    │   ├── axiosBaseQuery.js     RTK Query baseQuery adapter over axiosClient
    │   ├── apiSlice.js           createApi root, tagTypes, injectEndpoints target
    │   └── errors.js             normaliseApiError(), error code constants
    ├── routes/
    │   ├── RequireAuth.jsx       guard: authenticated only
    │   ├── RequireGuest.jsx      guard: unauthenticated only
    │   ├── RequireRole.jsx       guard: role check (super_admin)
    │   └── RouteErrorBoundary.jsx
    ├── layouts/
    │   ├── PublicLayout.jsx      landing header/footer
    │   ├── AuthLayout.jsx        centred card for login/register/reset
    │   ├── AppLayout.jsx         sidebar + top bar + content + quick add + notification panel
    │   └── AdminLayout.jsx       AppLayout variant with admin navigation
    ├── features/
    │   ├── landing/              LandingPage
    │   ├── auth/                 Login, Register, ForgotPassword, ResetPassword pages; authSlice.js; authApi.js
    │   ├── dashboard/            DashboardPage, StatCards, TodayWidget, UpcomingWidget, ProductivityWidget, QuickAdd
    │   ├── tasks/                TasksPage, TaskDetailsPage, TodayPage, UpcomingPage, CompletedPage,
    │   │                         TaskList, TaskItem, TaskForm, SubtaskList, TaskFilters, TagInput; tasksApi.js
    │   ├── projects/             ProjectsPage, ProjectDetailsPage, ProjectCard, ProjectForm; projectsApi.js
    │   ├── categories/           CategoriesPage, CategoryForm, ColorPicker; categoriesApi.js
    │   ├── calendar/             CalendarPage, MonthView, WeekView, DayView, AgendaView; calendarApi.js
    │   ├── notifications/        NotificationBell, NotificationPanel, NotificationItem; notificationsApi.js
    │   ├── analytics/            AnalyticsPage, ProductivityChart, DistributionCharts, CompletionStats; analyticsApi.js
    │   ├── profile/              ProfilePage, AvatarUploader, ChangePasswordForm; profileApi.js
    │   ├── settings/             SettingsPage, AppearanceSection, NotificationPrefsSection,
    │   │                         SessionsSection, PrivacySection; settingsApi.js
    │   └── admin/                AdminDashboardPage, AdminUsersPage, UserDetailDrawer,
    │                             AdminSettingsPage, AdminActivityPage; adminApi.js
    ├── components/
    │   ├── ui/                   Button, IconButton, Input, Textarea, Select, Checkbox, Switch, Badge,
    │   │                         Dialog, ConfirmDialog, Drawer, Dropdown, Tabs, Tooltip, Toast, Skeleton,
    │   │                         Avatar, Pagination, DatePicker, EmptyState, Spinner
    │   ├── feedback/             ErrorState, NotFound, Forbidden, OfflineBanner, AnnouncementBanner, MaintenancePage
    │   └── charts/               ChartContainer (theme-aware wrapper), ChartDataTable (accessible fallback)
    ├── hooks/                    useTheme, useDebounce, useMediaQuery, useDocumentTitle, useUrlFilters,
    │                             useHotkeys, usePageVisibility, useOnlineStatus
    ├── lib/                      dates.js (tz helpers), format.js, constants.js (enums mirrored from API),
    │                             contrast.js (readable text on category colour), validation/ (zod schemas)
    ├── state/
    │   └── uiSlice.js            theme, sidebar, dialogs, quick-add state
    └── styles/
        └── index.css             @import "tailwindcss"; dark variant; theme tokens (CSS variables)
```

**Import rules** (enforced by ESLint):

- features may import from `components/`, `hooks/`, `lib/`, `api/`, `state/`, `layouts/`;
- features must not import from other features, except through the RTK Query endpoints they expose;
- `components/ui` imports nothing from `features/`.

---

## 3. Application Bootstrap

```mermaid
sequenceDiagram
    autonumber
    participant HTML as index.html
    participant Main as main.jsx
    participant Boot as AppBootstrap
    participant API as API /api/v1
    participant Router as RouterProvider
    HTML->>HTML: Inline script applies theme class before paint
    HTML->>Main: Load module bundle
    Main->>Boot: Render Provider, AppBootstrap, RouterProvider
    Boot->>API: GET /platform/public-settings
    Boot->>API: GET /users/me
    alt 200 user
        API-->>Boot: user
        Boot->>Boot: auth.status = authenticated, apply server theme
    else 401
        API-->>Boot: 401
        Boot->>API: POST /auth/refresh once
        alt refresh ok
            API-->>Boot: user
            Boot->>Boot: auth.status = authenticated
        else refresh fails
            Boot->>Boot: auth.status = unauthenticated
        end
    end
    Boot->>Router: Guards evaluate with a resolved auth status
```

While `auth.status` is `unknown`, guards render a full-screen splash (logo + spinner, `aria-busy="true"`) instead of redirecting. This prevents a flash of the login page for signed-in users.

---

## 4. Routing Architecture

Routing uses React Router DOM's data router (`createBrowserRouter`) with nested layouts, `lazy` route modules, and `errorElement` per branch.

### 4.1 Route Table

| Path | Page | Access | Layout | Primary API calls |
|---|---|---|---|---|
| `/` | LandingPage | Public. Authenticated users are redirected to `/dashboard` | Public | `GET /platform/public-settings` |
| `/login` | LoginPage | Guest only | Auth | `POST /auth/login` |
| `/register` | RegisterPage | Guest only | Auth | `POST /auth/register` |
| `/forgot-password` | ForgotPasswordPage | Guest only | Auth | `POST /auth/forgot-password` |
| `/reset-password` | ResetPasswordPage | Public (any auth state) | Auth | `POST /auth/reset-password/verify`, `POST /auth/reset-password` |
| `/dashboard` | DashboardPage | Authenticated | App | `GET /analytics/overview`, `GET /tasks?view=today`, `GET /calendar/upcoming`, `GET /analytics/productivity` |
| `/tasks` | TasksPage | Authenticated | App | `GET /tasks` (filters from URL), `GET /categories`, `GET /projects`, `GET /tasks/tags` |
| `/tasks/:id` | TaskDetailsPage | Authenticated | App | `GET /tasks/:taskId` |
| `/today` | TodayPage | Authenticated | App | `GET /tasks?view=overdue&dueTo=<yesterday>`, `GET /tasks?view=today` |
| `/upcoming` | UpcomingPage | Authenticated | App | `GET /calendar/upcoming?days=14` |
| `/completed` | CompletedPage | Authenticated | App | `GET /tasks?view=completed` |
| `/calendar` | CalendarPage | Authenticated | App | `GET /calendar?from&to`, `GET /calendar/upcoming` |
| `/projects` | ProjectsPage | Authenticated | App | `GET /projects` |
| `/projects/:id` | ProjectDetailsPage | Authenticated | App | `GET /projects/:projectId`, `GET /tasks?projectId=:id` |
| `/categories` | CategoriesPage | Authenticated | App | `GET /categories` |
| `/analytics` | AnalyticsPage | Authenticated | App | `GET /analytics/productivity`, `/distribution`, `/completion`, `/overview` |
| `/profile` | ProfilePage | Authenticated | App | `GET /users/me`, `PATCH /users/me`, `PATCH /users/me/password`, avatar endpoints |
| `/settings` | SettingsPage | Authenticated | App | `/users/me/settings`, `/users/me/sessions`, `/users/me/export`, `DELETE /users/me`, `POST /auth/logout-all` |
| `/admin` | AdminDashboardPage | Super Admin | Super Admin | `GET /admin/overview`, `GET /admin/activity?limit=10` |
| `/admin/tenants` | AdminTenantsPage | Super Admin | Super Admin | `GET /admin/tenants`, `GET/PATCH /admin/tenants/:tenantId` |
| `/admin/users` | AdminUsersPage | Admin | Admin | `GET /admin/users`, `GET /admin/users/:userId`, `PATCH /admin/users/:userId/status` |
| `/admin/settings` | AdminSettingsPage | Admin | Admin | `GET/PATCH /admin/settings` |
| `/admin/activity` | AdminActivityPage | Admin | Admin | `GET /admin/activity` |
| `*` | NotFound | Public | Contextual | — |

`/admin/activity` was **added** in Phase 01 to satisfy "Monitor platform activity" (FR-ADM-10) with a dedicated, filterable page. The three admin routes from the brief are unchanged.

The notification centre is a slide-over panel in `AppLayout`, available on every authenticated page, so it has no route of its own.

### 4.2 Route Tree

```mermaid
flowchart TD
    root["Root route<br/>errorElement: RouteErrorBoundary"]
    root --> pub["PublicLayout"]
    pub --> landing["/ LandingPage"]
    root --> guest["RequireGuest + AuthLayout"]
    guest --> login["/login"]
    guest --> register["/register"]
    guest --> forgot["/forgot-password"]
    root --> resetLayout["AuthLayout, any auth state"]
    resetLayout --> reset["/reset-password"]
    root --> auth["RequireAuth + AppLayout"]
    auth --> dash["/dashboard"]
    auth --> tasks["/tasks"]
    auth --> taskId["/tasks/:id"]
    auth --> today["/today"]
    auth --> upcoming["/upcoming"]
    auth --> completed["/completed"]
    auth --> cal["/calendar"]
    auth --> projects["/projects"]
    auth --> projectId["/projects/:id"]
    auth --> cats["/categories"]
    auth --> analytics["/analytics"]
    auth --> profile["/profile"]
    auth --> settings["/settings"]
    root --> admin["RequireAuth + RequireRole admin + AdminLayout"]
    admin --> adminHome["/admin"]
    admin --> adminUsers["/admin/users"]
    admin --> adminSettings["/admin/settings"]
    admin --> adminActivity["/admin/activity"]
    root --> nf["* NotFound"]
```

### 4.3 Guards and Redirect Rules

| Guard | Condition | Behaviour |
|---|---|---|
| `RequireAuth` | `auth.status === "unknown"` | Render the splash screen (no redirect yet). |
| | `auth.status === "unauthenticated"` | `<Navigate to="/login?redirect=<current path+search>" replace />`. |
| | `auth.status === "authenticated"` | Render the child routes. |
| `RequireGuest` | authenticated | `<Navigate to={user.role === "super_admin" ? "/admin" : "/dashboard"} replace />`. |
| | otherwise | Render the child routes. |
| `RequireRole role="super_admin"` | `user.role !== "super_admin"` | Render the **Forbidden (403)** page inside AppLayout, with a link to the dashboard. No redirect, so the URL the user typed stays visible. |
| Landing `/` | authenticated | Redirect to `/dashboard`. |

**Post-login redirect.** After login, the app navigates to the `redirect` query parameter **only if** it is a same-origin relative path. It must start with a single `/`, must not start with `//` or `/\`, and must not contain a scheme. Otherwise it falls back to `/dashboard` (users) or `/admin` (admins). This prevents open redirects.

```mermaid
flowchart TD
    nav["Navigation to a route"] --> status{"auth.status"}
    status -->|unknown| splash["Show splash until session restore completes"]
    status -->|unauthenticated| isProtected{"Route requires auth?"}
    isProtected -->|no| render1["Render public page"]
    isProtected -->|yes| toLogin["Redirect to /login with redirect param"]
    status -->|authenticated| isGuest{"Guest-only route?"}
    isGuest -->|yes| toHome["Redirect to /dashboard or /admin"]
    isGuest -->|no| isAdmin{"Admin route?"}
    isAdmin -->|no| render2["Render page"]
    isAdmin -->|yes| role{"role is super_admin?"}
    role -->|yes| render3["Render admin page"]
    role -->|no| forbidden["Render 403 Forbidden page"]
```

### 4.4 Handling Unauthorised Situations at Runtime

| Situation | Detection | Frontend response |
|---|---|---|
| Access token expired during use | API `401 TOKEN_EXPIRED` / `UNAUTHENTICATED` | Silent refresh and replay (§8.3). The user notices nothing. |
| Refresh fails (session revoked or expired) | `POST /auth/refresh` → `401` | Dispatch `sessionExpired`, reset the API cache, toast "Your session has ended. Please sign in again.", redirect to `/login?redirect=…`. |
| Account suspended | Any API `403 ACCOUNT_SUSPENDED` | Dispatch `loggedOut`, reset the cache, show the login page with a persistent suspension notice. |
| Non-admin calls an admin API (should not happen through the UI) | `403 FORBIDDEN` | Render the Forbidden state. Report to error tracking. |
| Resource not owned or missing | `404 NOT_FOUND` | Page-level "Not found" state with a link back to the list. |
| Maintenance mode | `503 MAINTENANCE_MODE` | Render MaintenancePage with the admin-provided message. Re-check every 60 s. |

### 4.5 Code Splitting

- Every page is a `lazy` route module, so each route ships its own chunk.
- The admin branch (`features/admin`) and Recharts-based pages (`analytics`, dashboard productivity widget) are separate chunks. Users who are not admins never download admin code.
- Shared vendor chunks: React and React Router, Redux Toolkit, Recharts (loaded only on demand).

### 4.6 Page Titles and Scroll

- `useDocumentTitle` sets titles like "Today · My Todo".
- `<ScrollRestoration />` restores scroll on back/forward navigation.
- Focus moves to the page `h1` after each navigation, so screen readers announce the change.

---

## 5. Layouts

| Layout | Composition | Notes |
|---|---|---|
| `PublicLayout` | Header (logo, theme toggle, Login/Register buttons), content, footer | Used by the landing page. |
| `AuthLayout` | Centred card, logo, theme toggle, announcement or maintenance banner | Used by the auth pages. |
| `AppLayout` | Skip link · `Sidebar` (Dashboard, Today, Upcoming, Tasks, Completed, Calendar, Projects, Categories, Analytics; Admin link for admins) · `Topbar` (search, quick add button, theme toggle, NotificationBell, user menu) · `<main>` outlet · `NotificationPanel` drawer · `QuickAddDialog` · `AnnouncementBanner` · `OfflineBanner` · toast region | The sidebar becomes a drawer below `md`. |
| `AdminLayout` | Same shell as `AppLayout` with an admin sub-navigation (Overview, Users, Activity, Settings) and an "Admin" badge | Lets admins switch back to their own workspace. |

---

## 6. Component Architecture

### 6.1 Layers

```mermaid
flowchart TB
    pages["Pages<br/>route entry points: compose features, read URL state"]
    feature["Feature components<br/>TaskItem, ProjectCard, MonthView: use feature API hooks"]
    shared["Shared components<br/>ErrorState, EmptyState, ChartContainer, Pagination"]
    ui["UI primitives<br/>Button, Input, Dialog, Toast: no data fetching, fully accessible"]
    pages --> feature
    pages --> shared
    feature --> shared
    feature --> ui
    shared --> ui
```

| Layer | May fetch data? | May read Redux? | Styling |
|---|:---:|:---:|---|
| Pages | ✔ (RTK Query hooks) | ✔ | Layout only |
| Feature components | ✔ (their own feature's hooks) | ✔ (selectors) | Tailwind utilities with semantic tokens |
| Shared components | ✘ | ✘ (props only) | Tokens |
| UI primitives | ✘ | ✘ | Tokens, variants via a small `cva`-style helper in `lib/` |

### 6.2 Conventions

- Function components and hooks only. One component per file, `PascalCase.jsx`. Hooks are `useXxx.js`.
- Props are documented with JSDoc `@param` blocks (no TypeScript). Defaults come from default parameters.
- Presentational components receive data and callbacks. They do not call APIs.
- Lists use stable `id` keys. Large lists are paginated server-side (no virtualisation needed at 20–100 items).
- Icons come from `lucide-react`, imported per icon (tree-shaken), with `aria-hidden="true"` when decorative.
- Never use `dangerouslySetInnerHTML`. User text is always rendered as text. Line breaks are preserved with `whitespace-pre-wrap`.

### 6.3 Key Composite Components

| Component | Responsibility |
|---|---|
| `TaskItem` | Checkbox (optimistic complete with Undo toast), title, priority icon and label, due-date chip (overdue styling), category chip, project chip, subtask progress, overflow menu (edit, delete). |
| `TaskForm` | Create and edit, used in a dialog or on the details page. Date and time picker with an all-day toggle, reminder picker, category and project selects (archived projects excluded), tag input with autocomplete, subtask editor. Client validation mirrors the API (Zod). Server `details` are mapped to fields. |
| `TaskFilters` | Search box (300 ms debounce), status, priority, category, project, tag, due presets, sort. Reads and writes URL search params via `useUrlFilters`. |
| `QuickAdd` | Single-input creation on the dashboard, Today and task list. Enter submits. Optional due and priority quick-picks. |
| `MonthView` / `WeekView` / `DayView` / `AgendaView` | Calendar renderings from `GET /calendar`. Keyboard navigable grid (arrow keys, Enter opens a day). |
| `NotificationBell` / `NotificationPanel` | Polls the unread count, lists notifications with infinite "Load more", mark read, mark all read, delete, clear read. |
| `ChartContainer` | Wraps Recharts `ResponsiveContainer`, injects theme colours from CSS variables, renders the title, text summary and a "View as table" toggle. |
| `ConfirmDialog` | Standard destructive confirmation. Supports a typed confirmation (account deletion) and choice options (project delete strategy). |

---

## 7. State Management

### 7.1 State Categories

| State kind | Where it lives | Examples |
|---|---|---|
| **Server state** | RTK Query cache (`api` slice) | Tasks, projects, categories, notifications, analytics, admin data, settings |
| **Session state** | `auth` slice | `status` (`unknown`, `authenticated`, `unauthenticated`), `user`, `sessionNotice` (expired, suspended) |
| **Global UI state** | `ui` slice | `theme` preference, `resolvedTheme`, `accentColor`, `sidebarOpen`, `quickAddOpen`, `notificationPanelOpen` |
| **URL state** | Search params | Task filters, sort and page; calendar `view` and `date`; analytics granularity and range; admin filters |
| **Local component state** | `useState` / `useReducer` | Form drafts, open menus, hover states |

Rule: data from the API is never copied into slices. Components read it from RTK Query hooks.

### 7.2 Store Shape

```text
store
├── auth   { status, user, sessionNotice }
├── ui     { theme, resolvedTheme, accentColor, sidebarOpen, quickAddOpen, notificationPanelOpen }
└── api    RTK Query internal cache (queries, mutations, subscriptions)
```

### 7.3 RTK Query Tags and Invalidation

`tagTypes`: `User`, `Settings`, `Session`, `Task`, `TaskTags`, `Category`, `Project`, `Calendar`, `Notification`, `UnreadCount`, `Analytics`, `AdminStats`, `AdminUser`, `PlatformSettings`, `Activity`.

| Mutation | Invalidates |
|---|---|
| Create, update or delete task; complete or reopen; subtask changes | `Task` (id and `LIST`), `TaskTags`, `Analytics`, `Calendar`, `Category` (counts), `Project` (id and `LIST` for progress) |
| Create, update or delete category | `Category`, `Task` (`LIST`; chips show names and colours), `Analytics`, `Calendar` |
| Create, update or delete project | `Project`, `Task` (`LIST`), `Analytics`, `Calendar` |
| Mark read, unread, all read, delete notification | `Notification`, `UnreadCount` |
| Update profile or settings | `User`, `Settings` |
| Revoke session | `Session` |
| Admin status change | `AdminUser` (id and `LIST`), `AdminStats`, `Activity` |
| Admin settings update | `PlatformSettings`, `Activity` |

**Optimistic updates** (`onQueryStarted` with `updateQueryData`, rolled back on failure) are used for:

- task complete and reopen,
- subtask toggle,
- notification read and unread,
- settings toggles (including theme).

**Logout, session expiry and suspension** dispatch `api.util.resetApiState()`, so no data from the previous user survives in memory.

---

## 8. API Communication

### 8.1 Axios Client

| Setting | Value |
|---|---|
| `baseURL` | `import.meta.env.VITE_API_BASE_URL` (e.g. `https://api.<domain>/api/v1` or `/api/v1`) |
| `withCredentials` | `true` (cookies) |
| `timeout` | 15,000 ms (export request overrides to 60,000 ms) |
| Default headers | `Accept: application/json`, `Content-Type: application/json` for JSON bodies |
| Request interceptor | Attaches a client-generated `X-Request-Id` (UUID via `crypto.randomUUID()`) |
| Response interceptors | (1) silent refresh on 401 (§8.3); (2) error normalisation (§8.2); (3) global handling of `ACCOUNT_SUSPENDED` and `MAINTENANCE_MODE` |

### 8.2 Error Normalisation

Every failed request is converted to one shape before it reaches components:

```text
{ status, code, message, details: [{ field, message }], requestId, isNetworkError, isTimeout }
```

- Network errors become `code: "NETWORK_ERROR"`. Timeouts become `code: "TIMEOUT"`.
- RTK Query receives this object as `error`. Forms map `details` to fields. Other errors become toasts or error states.

### 8.3 Silent Refresh (Single-Flight, Cross-Tab)

```mermaid
sequenceDiagram
    autonumber
    participant C as Component
    participant AX as Axios interceptor
    participant L as Web Locks API
    participant API as API
    C->>AX: GET /tasks
    AX->>API: request
    API-->>AX: 401 TOKEN_EXPIRED
    AX->>AX: Is a refresh already in flight in this tab?
    alt Not in flight
        AX->>L: request lock mt-refresh
        L-->>AX: lock granted
        AX->>API: POST /auth/refresh
        API-->>AX: 200 with new cookies
        AX->>L: release lock
    else Already in flight
        AX->>AX: await the shared refresh promise
    end
    AX->>API: replay GET /tasks once
    API-->>AX: 200
    AX-->>C: data
```

Rules:

- **Excluded from refresh:** requests to `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/forgot-password` and `/auth/reset-password*`, and responses with code `INVALID_CREDENTIALS`.
- Each original request is replayed **at most once** (flag `_retried`).
- When the Web Locks API is unavailable, the client falls back to the per-tab single flight. The server's 10-second grace window absorbs the rare simultaneous refresh from two tabs.
- A `BroadcastChannel("my-todo-auth")` relays `logout` and `session-expired` events, so all tabs sign out together.

### 8.4 Polling

- `GET /notifications/unread-count` uses RTK Query `pollingInterval: 60000`.
- Polling pauses while `document.visibilityState === "hidden"` and resumes, with an immediate refetch, on focus.
- When the count increases, a polite toast announces "You have N new notifications".

### 8.5 Retries

RTK Query retries idempotent `GET` queries up to 2 times with exponential backoff, for network or 5xx errors only. Mutations are never retried automatically.

---

## 9. Authentication State

```mermaid
stateDiagram-v2
    [*] --> unknown
    unknown --> authenticated : session restored
    unknown --> unauthenticated : no valid session
    unauthenticated --> authenticated : login or register succeeded
    authenticated --> unauthenticated : logout
    authenticated --> unauthenticated : refresh failed
    authenticated --> unauthenticated : account suspended
    authenticated --> authenticated : profile updated
```

| Action | Effect |
|---|---|
| `sessionRestored(user)` | `status = authenticated`. Apply the server theme preference. |
| `sessionMissing()` | `status = unauthenticated`. |
| `loggedIn(user)` | `status = authenticated`, navigate to the redirect target. |
| `loggedOut()` | Call `POST /auth/logout`, then `resetApiState`, broadcast to other tabs, navigate to `/login`. |
| `sessionExpired()` | `resetApiState`, `sessionNotice = "expired"`, navigate to `/login?redirect=…`. |
| `accountSuspended()` | `resetApiState`, `sessionNotice = "suspended"`, navigate to `/login`. |
| `userUpdated(user)` | Merge profile changes (name, avatar) into `auth.user`. |

Tokens are **never** stored in Redux, `localStorage` or `sessionStorage`. They live only in HTTP-only cookies. The SPA knows the user is signed in only because `GET /users/me` succeeds.

---

## 10. Theme Management

### 10.1 Model

| Concept | Values | Stored in |
|---|---|---|
| Theme preference | `light`, `dark`, `system` (default `system`) | `localStorage["mt-theme"]`, and `settings.theme` on the account |
| Resolved theme | `light` or `dark` | `ui.resolvedTheme` (derived) |
| Accent colour | `indigo`, `blue`, `emerald`, `rose`, `amber`, `violet` | `localStorage["mt-accent"]`, and `settings.accentColor` |

### 10.2 Implementation with Tailwind CSS

- Tailwind CSS v4 through `@tailwindcss/vite`. No JavaScript Tailwind config is required.
- Class-based dark mode is declared in `styles/index.css` with `@custom-variant dark (&:where(.dark, .dark *));`.
- Semantic **design tokens** are CSS variables defined for light under `:root` and for dark under `.dark`:
  - `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted`, `--color-border`,
  - `--color-primary` (from accent), `--color-danger`, `--color-warning`, `--color-success`,
  - `--color-priority-low`, `--color-priority-medium`, `--color-priority-high`, `--color-priority-urgent`.
- Components use token-based utilities (via `@theme` mapping), so most components need no `dark:` variants. `dark:` is reserved for exceptions.
- The accent is applied via `data-accent="<name>"` on `<html>`, which switches the `--color-primary*` variables.
- `color-scheme: light` or `dark` is set on `<html>`, so native controls and scrollbars match.
- Recharts colours are read from the CSS variables at render time and re-read when the theme changes.
- Every token pair is verified for WCAG AA contrast in both themes (NFR-A11Y-04).

### 10.3 No Flash of the Wrong Theme

A small inline script in `index.html` runs before the CSS and bundle load. It:

1. reads `localStorage["mt-theme"]`, defaulting to `system`,
2. resolves `system` with `matchMedia("(prefers-color-scheme: dark)")`,
3. toggles the `dark` class and sets `style.colorScheme` on `<html>`,
4. sets `data-accent` from `localStorage["mt-accent"]`.

The script's SHA-256 hash is allowlisted in the Content-Security-Policy `script-src` (see [SECURITY-ARCHITECTURE.md §14](SECURITY-ARCHITECTURE.md#14-security-headers)), so no `unsafe-inline` is needed.

### 10.4 Behaviour

```mermaid
flowchart TD
    change["User picks Light, Dark or System"] --> local["Update ui slice and localStorage<br/>apply class immediately"]
    local --> authed{"Signed in?"}
    authed -->|no| done1["Done: device-only preference"]
    authed -->|yes| patch["PATCH /users/me/settings theme<br/>optimistic, debounced 500 ms"]
    patch --> ok{"Saved?"}
    ok -->|yes| done2["Done: synced to account"]
    ok -->|no| revert["Revert to previous theme and show error toast"]
    login["Login or session restore"] --> server["Server settings.theme overrides localStorage"]
    os["OS theme changes"] --> sys{"Preference is system?"}
    sys -->|yes| reapply["Re-resolve and apply live"]
    sys -->|no| ignore["Ignore"]
```

---

## 11. Error Handling

| Level | Mechanism |
|---|---|
| Route | Each layout branch defines `errorElement: <RouteErrorBoundary />`. It shows a friendly message, the `requestId` reference (when available), and "Try again" / "Go to dashboard" buttons. The rest of the shell stays usable. |
| App | A top-level error boundary catches anything outside the router and shows a minimal reload screen. |
| Data | RTK Query `isError` states render `ErrorState` with retry. `404` renders a not-found state. |
| Forms | Server `VALIDATION_ERROR` details are shown inline. Other errors appear as a form-level alert (`role="alert"`). Input is preserved. |
| Mutations | Failed optimistic updates roll back, with a toast that includes a Retry action where safe. |
| Network | `OfflineBanner` appears on `offline` events. Queries refetch on reconnect. |
| Reporting | Unexpected errors go to the error-tracking service (tool to be decided), tagged with route and `requestId`. |

---

## 12. Forms and Validation

- Forms are controlled components with a small shared `useForm` hook in `lib/` (no extra form library).
- Client validation uses **Zod** schemas in `lib/validation/` that mirror the server rules (lengths, enums, password policy) for instant feedback. The **server remains authoritative**.
- Errors appear after blur or submit, never while typing the first characters. They are linked with `aria-describedby`, and `aria-invalid` is set.
- Submit buttons show a pending state and are disabled while a request is in flight (prevents duplicate creation).

---

## 13. Performance

| Technique | Applied to |
|---|---|
| Route-level code splitting | All pages. Admin and chart pages are isolated. |
| Server-side pagination | All lists (20 per page). |
| Debounced search | 300 ms. |
| Memoisation | `React.memo` on `TaskItem` and calendar cells. Stable callbacks in list rows. |
| Optimistic UI | Completion, subtask toggle, read state, settings. |
| Cache reuse | RTK Query `keepUnusedDataFor: 60` s. Prefetch the task details on hover/focus of a task link. |
| Asset strategy | Hashed filenames with long-term immutable caching on Vercel. `index.html` uses `no-cache`. |
| Fonts | System font stack (no web-font download) or one self-hosted variable font with `font-display: swap`. |

Budgets are defined in NFR-PERF-05 to NFR-PERF-07.

---

## 14. Accessibility Implementation

- Semantic landmarks, a skip-to-content link, one `h1` per page, logical heading order.
- All UI primitives follow WAI-ARIA Authoring Practices patterns: dialog (focus trap, `Esc`, focus return), menu, tabs, combobox (tag input), switch, and calendar grid.
- Visible focus ring token (`--color-focus`) in both themes.
- Status conveyed with text and icon, not colour alone (priorities, overdue, statuses).
- Toast region uses `aria-live="polite"`. Errors use `role="alert"`.
- Charts provide a text summary and a data-table toggle.
- `prefers-reduced-motion` disables transitions and animated chart entry.
- Automated axe checks in Playwright for every route in both themes (NFR-A11Y-01).

---

## 15. Responsive Design

| Breakpoint | Layout behaviour |
|---|---|
| < 640 px (`base`) | Sidebar is an off-canvas drawer. Calendar month view becomes the agenda list. Dialogs are full-screen sheets. Admin tables become cards. Filters live in a bottom sheet. |
| ≥ 640 px (`sm`) | Month grid enabled. Two-column forms where useful. |
| ≥ 768 px (`md`) | Collapsible icon sidebar. Admin tables shown as tables. |
| ≥ 1024 px (`lg`) | Persistent sidebar. Calendar shows the upcoming panel side by side. Dashboard in a 3-column grid. |
| ≥ 1280 px (`xl`) | Wider content max-width (`max-w-7xl`). Task details with a side panel. |

Styles are written mobile-first. Touch targets are ≥ 44 px on touch layouts.

---

## 16. Testing Strategy

| Level | Tooling | Scope |
|---|---|---|
| Unit | Vitest | `lib/` (dates, contrast, formatters), slices, `useUrlFilters`, error normalisation, redirect sanitiser |
| Component | Vitest + React Testing Library + jsdom | UI primitives (keyboard and ARIA), TaskItem, TaskForm validation, guards |
| API layer | Vitest + Axios mock adapter or MSW | Refresh single-flight, replay-once, suspension handling |
| End-to-end | Playwright (Chromium, Firefox, WebKit) | Register → dashboard, login/logout, task CRUD, filters via URL, calendar navigation, theme persistence, admin suspend flow, axe scans |

---

## 17. Build and Environment Configuration

| Item | Value |
|---|---|
| Dev server | `vite` on `http://localhost:5173`. `server.proxy['/api'] = 'http://localhost:5000'` keeps local cookies same-origin. |
| Build | `vite build` → `dist/` with hashed assets and source maps uploaded to error tracking (not served publicly). |
| Env vars | `VITE_API_BASE_URL` (required), `VITE_APP_NAME` (default "My Todo"). All `VITE_*` values are public. Never put secrets in them. |
| `vercel.json` | `rewrites`: `{ "source": "/((?!api/).*)", "destination": "/index.html" }` (SPA fallback). In topology B also `{ "source": "/api/:path*", "destination": "https://<render-service>.onrender.com/api/:path*" }`. `headers`: CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'none'`. |
| Lint | `eslint.config.js` with React, React Hooks, JSX a11y and import-boundary rules. |
