# Taskly

Taskly is a JavaScript MERN productivity app with account-based tasks, goals, projects, calendar, analytics and notifications. It has a React/Vite frontend and an Express/Mongoose API backed by MongoDB.

## Requirements

- Node.js 22.9 or newer
- npm
- MongoDB Atlas or a local MongoDB replica set (transactions are available on replica sets)

## Local development

1. Configure the API environment from the example:

   ```powershell
   cd backend
   npm ci
   npm run setup:env
   ```

   Edit `backend/.env` and set `MONGODB_URI`. For a local replica set, `npm run db:dev` can start one when `mongod` is installed.

2. Start the API in one terminal:

   ```powershell
   cd backend
   npm run dev
   ```

3. Start the frontend in another terminal:

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

4. Open `http://localhost:5173`, create an account, and check API readiness at `http://localhost:5000/health`.

The Vite development server proxies `/api` to `http://localhost:5000`; the browser uses same-origin HTTP-only cookies locally.

## Tests and quality checks

Run from each package directory:

```powershell
# backend
npm test
npm run lint

# frontend
npm test
npm run lint
npm run build
```

Backend tests cover validation, tenant query guards, role validation, date/recurrence helpers and the unauthenticated API shell. Frontend native Node tests cover date conversion, form validation and safe redirects. Database-backed cross-tenant and browser end-to-end tests require a dedicated test MongoDB and browser automation setup; see [deployment and operations](docs/DEPLOYMENT.md).

## Configuration

The backend validates its environment at startup. Copy `backend/.env.example` for local development. Never commit `.env` files or put server secrets in `VITE_*` variables. For variable descriptions and production requirements, read [backend environment configuration](backend/API.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

The frontend API URL is set at build time with `VITE_API_URL`, including `/api/v1`, for example `https://api.example.com/api/v1`.

## AI Study Planner

The AI Study Planner (sidebar: **AI Study Planner**) generates personalised study schedules with Google Gemini or Anthropic Claude. It is optional. For free local testing, create a Gemini API key in [Google AI Studio](https://aistudio.google.com), set `GEMINI_API_KEY` in `backend/.env` (Gemini is the default provider outside production), and restart the API. For Claude, set `AI_PROVIDER=anthropic` and `ANTHROPIC_API_KEY`. Without a key, the rest of the app works and the planner explains that AI is not configured. Configuration, behaviour, limits and troubleshooting: [docs/STUDY-PLANNER.md](docs/STUDY-PLANNER.md).

The study planner integration tests need a disposable MongoDB database: set `TEST_MONGODB_URI` (for example `mongodb://127.0.0.1:27017/my_todo_phase06_test`) before `npm test` in `backend/`. The suite drops that database when it finishes.

## API and architecture

- API routes and request/response contracts: [backend/API.md](backend/API.md)
- Overall architecture and data boundaries: [docs/SYSTEM-ARCHITECTURE.md](docs/SYSTEM-ARCHITECTURE.md)
- Security controls: [docs/SECURITY-ARCHITECTURE.md](docs/SECURITY-ARCHITECTURE.md)
- Database relationships and indexes: [docs/DATABASE-DESIGN.md](docs/DATABASE-DESIGN.md)
- Single Super Admin, tenant isolation and safe legacy migration: [docs/TENANT-ARCHITECTURE.md](docs/TENANT-ARCHITECTURE.md)
- Feature scope: [docs/FUNCTIONAL-REQUIREMENTS.md](docs/FUNCTIONAL-REQUIREMENTS.md)

## Deployment status

Vercel and Render configuration files are included, but deployment is not complete until a Vercel project, Render service, MongoDB Atlas database, SMTP provider, and production domains are connected and verified. Follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md); do not use placeholder domains or secrets as production values.
