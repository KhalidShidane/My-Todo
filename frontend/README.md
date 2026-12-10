# Taskly — Frontend

React + Vite single-page app (JavaScript/JSX only), connected to the Phase 03 REST API with cookie-based authentication and MongoDB-backed workspace data.

## Run

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve the production build
npm test          # date and validation unit tests
npm run lint
```

Run the backend first using [backend/API.md](../backend/API.md), then register an account. The Vite server proxies `/api` to `http://localhost:5000`; session tokens are kept in HTTP-only cookies. Theme and other account preferences are loaded from and saved to the API. A one-time migration imports legacy browser-only goals and removes that legacy entry after successful migration.

## Structure

```text
src/
  app/            store.js (Redux), router.jsx (routes, lazy pages)
  components/
    ui/           design-system primitives (Button, Input, Dialog, DropdownMenu, Tabs, Toaster…)
    common/       app-level building blocks (Logo, PageHeader, StatCard, badges, ConfirmDialog…)
    layout/       Sidebar, Topbar, NotificationMenu, UserMenu, mobile drawer and tab bar
    charts/       theme-aware Recharts wrappers with table views
  features/       one folder per feature: pages, feature components, Redux slice
  layouts/        AppLayout, PublicLayout, AuthLayout
  routes/         route guards, page fallback
  hooks/          useTheme, useMediaQuery, useToast, useHotkeys…
  lib/            constants (mirror the API enums), dates, validation, formatting
  mock/           sample data retained for deferred demo/admin features
  services/       Axios API client, workspace API and Redux persistence middleware
  state/          app-wide slices: settings, ui, toasts, workspace loading
  styles/         index.css: design tokens, light/dark themes, typography scale
```

Architecture reference: [../docs/FRONTEND-ARCHITECTURE.md](../docs/FRONTEND-ARCHITECTURE.md). Phase notes: [../docs/PHASE-02-REPORT.md](../docs/PHASE-02-REPORT.md).
