# My Todo — Security Architecture

| Attribute | Value |
|---|---|
| Document | SECURITY-ARCHITECTURE.md |
| Version | 1.0 (Phase 01 baseline) |
| Date | 2026-11-26 |
| Related | [BACKEND-ARCHITECTURE.md](BACKEND-ARCHITECTURE.md), [DATABASE-DESIGN.md](DATABASE-DESIGN.md), [API-SPECIFICATION.md](API-SPECIFICATION.md), [NON-FUNCTIONAL-REQUIREMENTS.md](NON-FUNCTIONAL-REQUIREMENTS.md) |

---

## 1. Security Objectives and Scope

| Objective | Meaning for My Todo |
|---|---|
| **Confidentiality** | A user's workspace is readable only by that user. Credentials and tokens are never exposed to scripts, logs or other users. |
| **Integrity** | Only the owner can change their data. Roles and account status can only be changed by the right actor. Input cannot alter queries. |
| **Availability** | Abuse (brute force, floods, expensive queries) cannot take the service down for others. |
| **Accountability** | Security-relevant and administrative actions are recorded in an audit log. |

Scope: the SPA, the Express API, MongoDB Atlas, cookies, deployment configuration, email and storage integrations. Baseline standard: **OWASP ASVS v4 Level 1**, plus selected Level 2 controls (session management, access control), and coverage of the **OWASP Top 10 (2021)**.

---

## 2. Threat Model

### 2.1 Assets

| Asset | Sensitivity |
|---|---|
| Passwords and password hashes | Critical |
| Access and refresh tokens, password-reset tokens | Critical |
| JWT signing secret, database credentials, provider API keys | Critical |
| Workspace content (tasks, projects, categories, notifications) | High (personal data) |
| Account data (name, email, avatar, time zone) | High (personal data) |
| Admin capabilities (suspension, platform settings) | High |
| Audit logs | Medium |

### 2.2 Threat Actors

- Anonymous internet attackers: credential stuffing, enumeration, injection, DoS.
- Authenticated malicious users trying to read or modify other users' data (IDOR), or to escalate to admin.
- Attackers with a stolen cookie or token (XSS on another site, malware, shared device).
- Malicious or compromised third-party scripts (supply chain).
- Insider misuse of admin capabilities.

### 2.3 Trust Boundaries

```mermaid
flowchart LR
    subgraph untrusted["Untrusted: Internet"]
        browser["Browser running the SPA<br/>user-controlled"]
        attacker["Attacker"]
    end
    subgraph edge["Platform edge: TLS termination"]
        vercel["Vercel CDN"]
        renderlb["Render load balancer"]
    end
    subgraph trusted["Trusted: application"]
        api["Express API<br/>validates and authorizes everything"]
    end
    subgraph data["Restricted: data"]
        atlas[("MongoDB Atlas<br/>IP access list, TLS, least-privilege user")]
    end
    browser --> vercel
    browser --> renderlb
    attacker --> renderlb
    renderlb --> api
    api --> atlas
```

Everything arriving at the API is untrusted, including requests from our own SPA, since the browser is controlled by the user. The frontend performs **no** security enforcement that the API does not repeat.

### 2.4 STRIDE Summary

| Threat | Examples | Primary controls (section) |
|---|---|---|
| **S**poofing | Credential stuffing, stolen session cookie, forged JWT | bcrypt (§3), rate limits and lockout (§12), HttpOnly cookies (§5), algorithm pinning (§4), refresh rotation and reuse detection (§6) |
| **T**ampering | Mass assignment (`role`, `tenantId`), NoSQL operator injection, modifying another tenant's task | Strict Zod schemas (§10), operator-key rejection (§11), tenant-scoped writes and query guards (§9) |
| **R**epudiation | Admin denies suspending a user | Append-only audit log (§18.4) |
| **I**nformation disclosure | IDOR reads, account enumeration, stack traces, secrets in logs | Ownership guard and 404 policy (§9), generic auth responses (§3, §18), secure errors (§16), log redaction (§17) |
| **D**enial of service | Login floods, huge payloads, ReDoS via search, unbounded analytics ranges | Rate limits (§12), 100 KB body limit, regex escaping and length caps (§11), range and pagination caps (API §2) |
| **E**levation of privilege | User calls admin API, edits own role, keeps access after suspension | Role read from DB per request (§8), role not writable, `tokenVersion` invalidation (§4, §6) |

---

## 3. Password Security (bcrypt)

| Control | Specification | Why |
|---|---|---|
| Algorithm | bcrypt via the `bcrypt` package. Cost factor **12** (`BCRYPT_COST`, allowed 10–14). | Adaptive, salted, slow hash. Resists offline cracking if the database leaks. |
| Cost calibration | Measured on the production instance. Target 100–400 ms per hash. | Balances attacker cost against login latency (NFR-SEC-01). |
| Input length | Max **72 UTF-8 bytes** (enforced by Zod) in addition to 8–72 characters. | bcrypt silently ignores bytes beyond 72. Rejecting them avoids a false sense of strength. |
| Policy | ≥ 8 characters, at least one letter and one digit. The client shows a strength meter. | Reasonable baseline without forcing composition patterns that reduce usability. |
| Storage | Only `passwordHash` is stored, with `select: false`. Never logged, never serialised. | Minimises exposure. |
| Timing equalisation | When the email does not exist, `bcrypt.compare` still runs against a constant dummy hash. | Prevents account enumeration via response timing. |
| Rehash on cost change | After a successful login, if the stored hash's cost is lower than the configured cost, it is re-hashed transparently. | Allows raising the cost over time. |
| Async hashing | Always the async API (runs on the libuv thread pool). | Does not block the event loop. |

---

## 4. JWT Authentication

| Aspect | Specification |
|---|---|
| Token type | Access token only. Refresh tokens are **not** JWTs (§6). |
| Algorithm | **HS256** with `JWT_ACCESS_SECRET` (≥ 256 bits of randomness). Verification pins `algorithms: ["HS256"]`, which rejects `alg: none` and algorithm confusion. |
| Claims | `sub` (user ID), `sid` (session ID), `tv` (user `tokenVersion`), `iat`, `exp`, `iss = my-todo-api`, `aud = my-todo-web`. **No role, email or personal data in the token.** |
| Lifetime | 15 minutes (`ACCESS_TOKEN_TTL_SECONDS = 900`). |
| Transport | HTTP-only cookie `mt_access` only (§5). Never in a response body, URL or `localStorage`. |
| Verification | Signature, `exp` (5 s clock tolerance), `iss` and `aud` are checked, **then** the user and its active session are checked in the database on every request: the user must exist, `status` must be `active`, the session must belong to that user and remain unrevoked/unexpired, and `tv` must equal `tokenVersion`. Authorization uses the **database** role, never a claim. |
| Revocation | Incrementing `tokenVersion` (logout-all, password change or reset, suspension) invalidates every outstanding access token immediately. Single-session logout and session revocation also invalidate that session's access token on the next API request. |
| Secret rotation | Optional `JWT_ACCESS_SECRET_PREVIOUS`. Verification tries the current then the previous secret, and signing always uses the current one. Rotate by moving current to previous, setting a new current, and removing previous after 15 minutes. |

**Why a short JWT plus database checks?** The JWT gives a tamper-proof identity. Per-request user and session lookups make suspension, role changes, and single-session revocation take effect immediately. Pure stateless JWTs cannot do that.

---

## 5. Cookie Strategy

### 5.1 Cookie Settings

| Attribute | `mt_access` | `mt_refresh` | Rationale |
|---|---|---|---|
| Value | Signed JWT | 256-bit random, base64url (opaque) | The refresh token is meaningless without the database. Only its SHA-256 hash is stored. |
| `HttpOnly` | ✔ | ✔ | Not readable by JavaScript, so XSS cannot exfiltrate tokens. |
| `Secure` | ✔ (production; `COOKIE_SECURE=true` enforced) | ✔ | HTTPS only. |
| `SameSite` | `Lax` | `Strict` | Cross-site requests do not carry auth cookies (CSRF defence). `Strict` on the refresh token because it is only ever needed by same-site XHR. |
| `Path` | `/api` | `/api/v1/auth` | The refresh token is sent **only** to auth endpoints, which minimises exposure. |
| `Domain` | Not set (host-only) | Not set (host-only) | Not shared with sibling subdomains. |
| `Max-Age` | 900 s | Remember me: 2,592,000 s (30 d). Otherwise unset (browser-session cookie), with a 7-day server-side session expiry. | The cookie dies when the token would. "Remember me" controls persistence. |

**Clearing:** logout, refresh failure and account deletion send `Set-Cookie` with the same `Path` and `Max-Age=0`.

### 5.2 Same-Site Deployment Requirement

The cookie design requires the SPA and the API to be **same-site** (ADR-04 in [SYSTEM-ARCHITECTURE.md §9.2](SYSTEM-ARCHITECTURE.md#92-why-the-topology-must-be-same-site-adr-04)):

- **Production:** `app.<domain>` and `api.<domain>`.
- **Previews:** Vercel rewrite of `/api/*` to Render (same-origin).

Cross-site deployment (`*.vercel.app` → `*.onrender.com`) is **not supported**. It would require `SameSite=None` third-party cookies, which major browsers block or restrict.

---

## 6. Session Management and Refresh-Token Rotation

### 6.1 Session Records

Each login creates a `sessions` document (see [DATABASE-DESIGN.md §4.6](DATABASE-DESIGN.md#46-sessions-supporting)) with `tokenHash = SHA-256(refreshToken)`, user agent, IP, `rememberMe` and an absolute `expiresAt`. Rotation never extends `expiresAt`, so sessions cannot live forever.

### 6.2 Login

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser SPA
    participant API as Express API
    participant DB as MongoDB
    B->>API: POST /auth/login with email, password, rememberMe
    API->>API: Check IP limit and per-email failure limit
    API->>DB: Find user by email including passwordHash
    alt Unknown email
        API->>API: bcrypt.compare against dummy hash
        API-->>B: 401 INVALID_CREDENTIALS
    else Account locked
        API-->>B: 429 TOO_MANY_ATTEMPTS
    else Wrong password
        API->>DB: Increment failedLoginAttempts, lock at 5
        API->>DB: Audit auth.login_failed
        API-->>B: 401 INVALID_CREDENTIALS
    else Correct password
        API->>DB: Reset counters, set lastLoginAt
        alt Suspended
            API-->>B: 403 ACCOUNT_SUSPENDED
        else Active
            API->>DB: Insert session with tokenHash and expiresAt
            API->>DB: Audit auth.login
            API-->>B: 200 user, Set-Cookie mt_access and mt_refresh
        end
    end
```

### 6.3 Rotation with Reuse Detection

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant API as Express API
    participant DB as sessions collection
    B->>API: POST /auth/refresh with cookie R1
    API->>DB: Find session where tokenHash equals hash of R1
    alt Active session found
        API->>DB: Conditional update: previousTokenHash R1, tokenHash R2, rotatedAt now
        API-->>B: 200, Set-Cookie new access token and R2
    else R1 matches previousTokenHash within 10 s grace
        API-->>B: 200, Set-Cookie new access token only
        Note over B,API: A concurrent tab already rotated, the browser keeps R2
    else R1 matches previousTokenHash after grace
        API->>DB: Revoke session with reason reuse_detected
        API->>DB: Audit auth.refresh_reuse_detected
        API-->>B: 401 REFRESH_TOKEN_INVALID, clear cookies
    else No match, revoked or expired
        API-->>B: 401 REFRESH_TOKEN_INVALID, clear cookies
    end
```

**Why rotation and reuse detection?** If a refresh token is stolen and used, both the attacker and the victim will eventually present tokens. The second use of an already-rotated token reveals the theft, and the session is killed for both. The 10-second grace window prevents false positives when two tabs refresh at the same moment. The client also serialises refreshes across tabs with the Web Locks API.

### 6.4 Session Termination Events

| Event | Sessions revoked | `tokenVersion` incremented | Cookies |
|---|---|:---:|---|
| Logout | Current | — | Cleared |
| Logout all devices | All | ✔ | Cleared |
| Revoke one session (settings) | That one | — | Cleared if it is the current one |
| Password change | All **other** sessions | ✔ | Re-issued for the current session |
| Password reset | All | ✔ | — (user signs in again) |
| Admin suspension | All | ✔ | — (next request fails) |
| Account deletion | All (deleted) | — | Cleared |
| Expiry | — (TTL removes) | — | Browser drops at `Max-Age` |

---

## 7. CSRF Protection

Cookies are sent automatically by browsers, so cookie-authenticated APIs must defend against cross-site request forgery. Layers:

1. **SameSite cookies** (`Lax` access, `Strict` refresh). Browsers do not attach them to cross-site sub-requests or cross-site `POST`s.
2. **Origin verification** (`verifyOrigin` middleware). Every `POST`, `PUT`, `PATCH` and `DELETE` with an authentication cookie must carry an `Origin` header (or, failing that, a `Referer`) that exactly matches `CORS_ORIGINS` or the API's own origin. Headerless non-browser requests are allowed only when they carry no auth cookie. This also covers same-site attacks from sibling subdomains, which `SameSite` does not.
3. **JSON-only bodies.** State-changing endpoints require `Content-Type: application/json` (`415` otherwise; the avatar upload is covered by layer 2). HTML forms cannot send JSON cross-origin without a CORS preflight, and preflights from foreign origins are refused.
4. **No state changes on `GET`.** All mutations use unsafe methods.

A synchronizer or double-submit CSRF token is not needed with these layers. It can be added later without API changes if a future integration requires it.

---

## 8. Role-Based Authorization

### 8.1 Model

| Role | Granted by | Permissions |
|---|---|---|
| `user` | Registration (default) | Current tenant workspace only (§9). |
| `super_admin` | Protected `seed-admin` script only | Own tenant workspace plus `/api/v1/admin/*` platform metadata and aggregate operations. Never other tenants' content. |

### 8.2 Enforcement

- The `authorize("super_admin")` middleware protects every admin route, so a new admin route cannot accidentally skip role authorization.
- The role comes from the **database** on each request (§4), so demotion takes effect immediately.
- `role` and `status` cannot be set by any user-facing schema (strict Zod objects).
- Admin guardrails: no self-status change (`CANNOT_MODIFY_SELF`), no changes to other admins (`CANNOT_MODIFY_ADMIN`), and the last active admin cannot delete their account (`LAST_ADMIN`).
- The admin UI bundle is lazy-loaded and only requested by admins. This reduces exposure, but it is **not** a security control. The API is the control.
- Every admin mutation writes an audit entry (§18.4).

### 8.3 Permission Matrix (API Level)

| Endpoint group | Guest | User | Admin |
|---|:---:|:---:|:---:|
| `/health`, `/platform/public-settings` | ✔ | ✔ | ✔ |
| `/auth/register`, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password*` | ✔ | ✔ | ✔ |
| `/auth/refresh`, `/auth/logout` | refresh cookie | ✔ | ✔ |
| `/auth/logout-all`, `/users/me/**` | ✘ | own | own |
| `/tasks/**`, `/categories/**`, `/projects/**`, `/calendar/**`, `/notifications/**`, `/analytics/**` | ✘ | own data | own data |
| `/admin/**` | ✘ | ✘ (`403`) | ✔ (metadata and aggregates only) |

---

## 9. Ownership Verification and Data Isolation

Ownership is enforced **only on the backend**, in four layers (detailed in [DATABASE-DESIGN.md §5](DATABASE-DESIGN.md#5-multi-user-data-isolation)):

1. **Identity from the token only.** `req.user.id` is derived from the verified JWT. No endpoint accepts a user or owner ID for workspace data.
2. **Strict input schemas.** `tenantId` and `owner` are not fields in any request schema. Unknown keys → `400`.
3. **Tenant-scoped queries.** Services resolve tenant context from the authenticated database user. Resource lookups include `{ _id, tenantId }`, and cross-references are checked against that tenant.
4. **Ownership-guard plugin.** Mongoose middleware throws on any query against tenant-owned models without a `tenantId` filter, unless an explicit, greppable server-side bypass reason is supplied (scheduler, Super Admin aggregates).

```mermaid
flowchart TD
    a["PATCH /tasks/:taskId by user B<br/>taskId belongs to user A"] --> b["authenticate: req.user.id is B"]
    b --> c["validate: taskId is an ObjectId<br/>body has no owner key"]
    c --> d["taskService.updateTask with B and taskId"]
    d --> e["findOneAndUpdate where _id is taskId and owner is B"]
    e --> f{"Matched?"}
    f -->|"no, owner is A"| g["404 NOT_FOUND<br/>same as a nonexistent ID"]
    f -->|"yes, B is the owner"| h["200 updated task"]
```

**404 instead of 403** for resources that are not owned: this prevents attackers from discovering which IDs exist (BR-03).

**Verification:** a dedicated cross-tenant integration suite covers every owned endpoint (NFR-SEC-04).

---

## 10. Input Validation (Zod)

| Rule | Detail |
|---|---|
| Coverage | Every route that receives `params`, `query` or `body` has a Zod schema, applied by `validate()` **before** the controller. Enforced by the route-registry test. |
| Strictness | Object schemas are strict: unknown keys are rejected. Prevents mass assignment and typos. |
| Types | IDs are 24-hex strings. Enums are closed sets. Numbers are bounded integers. Strings have min/max lengths. Dates must be ISO or `YYYY-MM-DD`. Booleans are parsed from `"true"`/`"false"` in queries. |
| Normalisation | Trimming, lowercasing emails and tags, uppercasing hex colours, de-duplicating tags. |
| Output | The parsed, typed result is placed in `req.validated`. Controllers never read raw `req.body`/`req.query`. |
| Error format | `400 VALIDATION_ERROR` with `details[{ field, message }]`. Never echoes raw input values. |
| Environment | `config/env.js` validates all environment variables at startup (fail fast). |
| Defence in depth | Mongoose schema validation (`maxlength`, `enum`, `match`) repeats critical constraints at the persistence layer. |

---

## 11. Injection and XSS Protection

| Threat | Controls |
|---|---|
| **NoSQL operator injection** (`{"email": {"$ne": null}}`) | Zod requires primitive types, so objects where strings are expected are rejected. `rejectOperatorKeys` rejects `$`-prefixed or dotted keys anywhere in the body. Express 5's simple query parser does not build nested objects from query strings. Mongoose `strictQuery` drops unknown filter paths. Queries are built from validated values only, never by spreading request objects into filters. |
| **Regex injection / ReDoS** | Search input is escaped (`escapeRegex`) and limited to 100 characters, so it is always a literal substring match. Searches are always prefixed by the owner index. |
| **Server-side JavaScript injection** | No `$where`, `$function`, `$accumulator` or `eval` usage. Enforced by lint rule and review. |
| **Prototype pollution** | Strict Zod objects strip or reject `__proto__` and `constructor`. Deep-merge of settings uses an explicit allowlisted path assignment, never recursive generic merge of user objects. |
| **Cross-site scripting (stored/reflected)** | React escapes all rendered text. `dangerouslySetInnerHTML` is forbidden (lint rule). User-generated text (titles, descriptions, bios, announcements) is rendered as plain text. A strict CSP (§14) blocks injected scripts even if an escape fails. Avatars never accept SVG. |
| **DOM XSS / open redirect** | The post-login `redirect` parameter is accepted only as a same-origin relative path (§4.3 of the frontend doc). No `javascript:` URLs are rendered from user data. |
| **Header / log injection** | Values are logged as structured JSON fields, never concatenated into log lines. Response headers never contain unvalidated user input. |
| **Email template injection** | Template variables are HTML-escaped. Reset URLs are built from `CLIENT_URL` + token, never from request headers such as `Host`. |

---

## 12. Rate Limiting and Brute-Force Protection

| Limiter | Limit | Key | Response |
|---|---|---|---|
| Global | 600 requests / 15 min | IP | `429 RATE_LIMITED` + `Retry-After` |
| Login | 10 / 15 min | IP | `429 RATE_LIMITED` |
| Account lockout | 5 consecutive failures → locked 15 min | Existing accounts: durable `lockUntil` on the user. **All** submitted emails, including unknown ones: a failure-only limiter keyed by SHA-256(email) with the same threshold. | `429 TOO_MANY_ATTEMPTS`. Unknown emails lock exactly like real ones, so lockout behaviour cannot be used to discover accounts. |
| Register | 5 / hour | IP | `429` |
| Forgot password | 5 / hour per IP. 3 / hour per email (silently not sent) | IP; SHA-256(email) | `202` (email limit) / `429` (IP limit) |
| Reset and verify | 10 / hour | IP | `429` |
| Refresh | 60 / 15 min | IP | `429` |
| Password change | 5 / 15 min | User ID | `429` |
| Account deletion | 5 / hour | User ID | `429` |
| Avatar upload | 10 / hour | User ID | `429` |
| Data export | 3 / 24 h | User ID | `429` |

Implementation notes:

- `express-rate-limit` with IETF `RateLimit` headers.
- **Client IP:** `trust proxy` is set to the exact number of proxy hops (`TRUST_PROXY`), so `req.ip` is the real client and not the proxy.
  - In topology A (custom domain) there is one hop: Render.
  - In topology B (Vercel rewrite), the hop count and header trust must be verified during deployment. Direct requests to the Render URL could otherwise spoof `X-Forwarded-For`, so in topology B **per-account** and **per-user** limits are the primary brute-force controls.
- **Store:** an in-memory store is acceptable with one instance. Before scaling to more than one instance, a shared store (MongoDB-backed or Redis) is required (AR-04).
- **Lockout trade-off:** an attacker can deliberately lock a victim's account for 15 minutes. This is accepted because the lock is temporary, password reset still works, and the per-IP limiter slows mass locking. CAPTCHA after repeated failures is a documented future option.

---

## 13. CORS

| Setting | Value | Why |
|---|---|---|
| `origin` | Exact-match allowlist from `CORS_ORIGINS` (e.g. `https://app.<domain>`). Never `*`. Never a reflected origin. Never a regex covering `*.vercel.app`. | Only our SPA may make credentialed cross-origin calls. Wildcard Vercel domains would include other people's apps. |
| `credentials` | `true` | Cookies are required. |
| `methods` | `GET, POST, PUT, PATCH, DELETE` | Minimal. |
| `allowedHeaders` | `Content-Type, X-Request-Id` | Minimal. |
| `exposedHeaders` | `X-Request-Id, RateLimit, RateLimit-Policy, Retry-After` | Needed by the client. |
| `maxAge` | 600 s | Fewer preflights. |

In topology B (same-origin through the Vercel rewrite), CORS is not exercised by the SPA. The allowlist still applies to any direct cross-origin attempt.

---

## 14. Security Headers

### 14.1 API (Helmet, JSON-only)

`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` · `Strict-Transport-Security: max-age=31536000; includeSubDomains` · `X-Content-Type-Options: nosniff` · `Referrer-Policy: no-referrer` · `Cross-Origin-Resource-Policy: same-site` · `X-Frame-Options: DENY` · `Cache-Control: no-store` (authenticated and auth responses) · `X-Powered-By` removed.

### 14.2 Frontend (Vercel `vercel.json` headers)

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' 'sha256-<theme-bootstrap-hash>'; style-src 'self'; img-src 'self' data: https://<avatar-storage-host>; font-src 'self'; connect-src 'self' https://api.<domain>; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (`preload` once the domain is final) |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` globally. `no-referrer` on `/reset-password`. |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=(), usb=()` |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `X-Frame-Options` | `DENY` (legacy browsers) |

The `style-src 'self'` target must be validated in the frontend foundation phase. React applies inline styles through the CSSOM, which CSP allows. If a dependency injects `<style>` elements, `style-src` may be relaxed to include `'unsafe-inline'`. This is accepted as low risk because `script-src` stays strict. The decision will be recorded.

---

## 15. Environment Variables and Secrets Management

| Rule | Detail |
|---|---|
| Source | Secrets exist only in Render/Vercel environment settings and local `.env` files. `.env*` is git-ignored except `.env.example` (placeholders only). |
| Validation | Zod env schema at startup: required presence, minimum secret length (≥ 43 chars), `COOKIE_SECURE=true` and no `*` origins in production. |
| Frontend | `VITE_*` variables are compiled into public JavaScript and treated as public. They never contain secrets. |
| Generation | Secrets are generated with a CSPRNG, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. |
| Separation | Different secrets and database users per environment (development, preview/staging, production). |
| Database credentials | Atlas user with `readWrite` on `my_todo` only. Strong random password. Atlas IP access list restricted to Render outbound IPs in production. |
| Rotation | JWT secret rotation via `JWT_ACCESS_SECRET_PREVIOUS` (§4). DB and provider credentials rotated at least annually and immediately on suspected exposure. |
| Scanning | Secret scanning in the repository (GitHub secret scanning or gitleaks in CI). |

The complete list of backend variables, including `JWT_ACCESS_SECRET_PREVIOUS`, is in [BACKEND-ARCHITECTURE.md §12](BACKEND-ARCHITECTURE.md#12-configuration).

---

## 16. Secure Error Handling

- One terminal `errorHandler` produces the standard envelope with a stable `code`, a user-safe `message` and the `requestId`.
- **5xx responses** always use the generic message "Something went wrong. Please try again." No stack traces, Mongo messages, query fragments, file paths or library names appear in production.
- **Auth errors are generic:** `INVALID_CREDENTIALS` for both unknown email and wrong password. `forgot-password` always returns `202`. Reset-token failures do not reveal whether the token ever existed.
- **Ownership failures return 404** (§9).
- Validation errors list field names and rule messages, but never echo the submitted values (which might be passwords).
- Full error detail (stack, cause, user ID, request ID) goes to server logs only, after redaction.

---

## 17. Sensitive Information Protection

| Data | Protection |
|---|---|
| Passwords | bcrypt only. Redacted from logs. Never returned. |
| Access and refresh tokens | HttpOnly cookies. Refresh stored as SHA-256 hash. Redacted from logs (`cookie`, `set-cookie` headers). |
| Reset tokens | Random 256-bit. Stored as SHA-256 hash. 30-minute single use. Sent only by email. The SPA strips the token from the URL with `history.replaceState` after reading it. Verified via POST body, never query. |
| Personal data in responses | DTO mappers allowlist fields. `select: false` on secrets. `Cache-Control: no-store`. |
| IP addresses | Stored for security in `sessions` and `audit_logs`. Displayed masked. TTL-bounded retention. |
| Admin view | Account metadata and counts only. No workspace content. Masked IPs. |
| Logs | pino redaction paths (see [BACKEND-ARCHITECTURE.md §15](BACKEND-ARCHITECTURE.md#15-logging)). Email bodies are not logged. |
| Transport and storage | TLS everywhere. Atlas encryption at rest. Backups inherit encryption. |
| Client storage | Only non-sensitive preferences in `localStorage` (`mt-theme`, `mt-accent`). No tokens or personal data in web storage. |

---

## 18. Account Lifecycle Security

### 18.1 Password Reset

```mermaid
sequenceDiagram
    autonumber
    participant U as User
    participant SPA as SPA
    participant API as API
    participant DB as MongoDB
    participant M as Email provider
    U->>SPA: Enters email on /forgot-password
    SPA->>API: POST /auth/forgot-password
    API-->>SPA: 202 generic message, always
    API->>DB: Find active user by email
    opt Account exists and is active
        API->>API: token = 32 random bytes, base64url
        API->>DB: Store SHA-256 of token, expires in 30 min
        API->>M: Send link CLIENT_URL/reset-password?token=...
        API->>DB: Audit auth.password_reset_requested
    end
    U->>SPA: Opens the emailed link
    SPA->>SPA: Read token, remove it from the address bar
    SPA->>API: POST /auth/reset-password/verify with token
    API-->>SPA: 200 valid or 400 INVALID_RESET_TOKEN
    U->>SPA: Submits a new password
    SPA->>API: POST /auth/reset-password with token and password
    API->>DB: Transaction: set hash, clear token, increment tokenVersion, revoke all sessions
    API->>DB: Security notification and audit entry
    API->>M: Send password changed confirmation
    API-->>SPA: 200, user signs in again
```

### 18.2 Suspension

- Effective immediately: `tokenVersion` is incremented and all sessions are revoked in one transaction. The next API call from any device fails with `403 ACCOUNT_SUSPENDED`. Refresh also fails.
- Login with correct credentials returns `403 ACCOUNT_SUSPENDED` only **after** password verification, so suspension status is not revealed to people who do not know the password.
- Data is preserved. Activation restores access, and the user signs in again.

### 18.3 Avatar Upload

| Control | Detail |
|---|---|
| Size | ≤ 2 MB (multer limit, enforced before buffering beyond the limit). |
| Type | Allowlist JPEG, PNG, WebP. Checked by MIME **and** magic bytes. SVG and GIF rejected. |
| Re-encoding | Image is cropped and re-encoded to 256 × 256 WebP, which strips EXIF (including GPS) and neutralises polyglot files. |
| Storage | External object storage under a random key (`avatars/<userId>-<random>.webp`), served from the storage domain, never from the API origin. Correct `Content-Type`. |
| Replacement | The previous object is deleted after the new one is stored. |

### 18.4 Audit Logging

- Audited actions are listed in [DATABASE-DESIGN.md §4.7](DATABASE-DESIGN.md#47-audit_logs-supporting): registrations, logins, failures, lockouts, logout-all, reset requests and completions, refresh-token reuse, password changes, account deletions, suspensions, activations and settings changes.
- Append-only: no update or delete API. Retention 180 days (TTL).
- Contains actor, target, action, IP, user agent and minimal metadata. Never secrets or workspace content.
- Admins read it via `/admin/activity` (FR-ADM-10).

### 18.5 Account Deletion

Deletion requires the current password and the typed confirmation `DELETE`. It runs as one transaction that removes all owned data, revokes sessions and clears cookies. The last active admin cannot delete their account.

---

## 19. Security Verification Checklist

To be executed in the quality phase and before each release.

| # | Check | Method |
|---|---|---|
| 1 | Cookies have `HttpOnly`, `Secure`, correct `SameSite` and `Path` | Integration test + browser devtools |
| 2 | JWT with `alg: none`, a wrong secret, wrong `aud`/`iss`, expired, or stale `tv` is rejected | Security test suite |
| 3 | Refresh rotation, grace window and reuse revocation behave as specified | Security test suite |
| 4 | Every owned endpoint returns 404 cross-tenant. Lists and exports never leak | Cross-tenant suite |
| 5 | Mass assignment (`owner`, `role`, `status`, `email` on profile) is rejected | Integration tests |
| 6 | Operator injection payloads in body and query are rejected | Integration tests |
| 7 | Login limiter, lockout and other rate limits trigger at the documented thresholds | Integration tests |
| 8 | Unsafe requests from a foreign `Origin` are rejected | Integration tests |
| 9 | Suspension blocks access immediately on all sessions | Integration test |
| 10 | No secrets in the repo or bundle. Env schema rejects weak production config | gitleaks + unit test |
| 11 | Security headers present (API and frontend). Frontend scanner grade A | Scanner |
| 12 | `npm audit --omit=dev --audit-level=high` clean | CI |
| 13 | 500 responses contain no internal details | Integration test |
| 14 | Logs contain no passwords, tokens or cookies | Log sampling + redaction unit test |
| 15 | Avatar upload rejects oversize, SVG and spoofed MIME | Integration tests |
| 16 | No TypeScript files exist (language rule) | CI guard |

---

## 20. Residual Risks

| ID | Risk | Rating | Treatment |
|---|---|:---:|---|
| RR-01 | No multi-factor authentication (including for admins). | Medium | Accepted for v1. Admins use strong unique passwords. MFA (TOTP) for admins is the top security enhancement for the next release. |
| RR-02 | No email verification, as required by "immediate access". Users could register addresses they do not own. | Low–Medium | Accepted by requirement. Password reset only reaches the true mailbox owner. A verification badge could be added later without blocking access. |
| RR-03 | Registration reveals whether an email is registered (`409 EMAIL_TAKEN`). | Low | Accepted UX trade-off. Mitigated by the register rate limit (5/hour/IP). |
| RR-04 | Targeted account lockout (15 min) by an attacker who knows a victim's email. | Low | Accepted. Temporary. Reset still works. CAPTCHA is a future option. |
| RR-05 | In-memory rate limits reset on restart and are per instance. | Low (single instance) | Shared store before horizontal scaling (AR-04). |
| RR-06 | Topology B: IP-based limits weaker because of extra proxy hops. | Low | Account and user-based limits remain. Topology A recommended for production. |
| RR-07 | Third-party provider compromise (email or storage). | Low | Least-privilege API keys, provider selection criteria (pending decisions D-02 and D-03). |

---

## 21. AI Study Planner (Phase 06)

| Control | Implementation |
|---|---|
| Credentials | `GEMINI_API_KEY` and `ANTHROPIC_API_KEY` are server environment variables, validated at startup and never stored in MongoDB, returned by APIs, logged or sent to the browser. Status endpoints expose only `configured`, the provider and model names, and the name (not value) of the missing key variable. Provider error text is replaced by fixed user-safe messages. On the Gemini free tier, Google may use submitted content to improve its products. |
| Authorization and isolation | All `/study-plans` routes run after `authenticate`, `platformAvailability` and `tenantContext`. Plan, topic, session and linked-task lookups combine the ID with `req.tenant`; other tenants' IDs return 404. `StudyPlan`, `StudyTopic`, `StudySession` and `AiUsage` use the tenant ownership guard. Verified by the MongoDB integration suite. |
| Input validation | Strict Zod schemas (unknown keys, including `owner` and `tenantId`, are rejected); date and capacity rules in the user's time zone; length limits on all text. |
| Prompt injection | Fixed system prompt. Student text is serialised as JSON inside `<student_data>` / `<adjustment_request>` blocks with `<` and `>` neutralised, and the model is told to treat it as data. The AI only receives the caller's own plan. |
| Malicious or malformed output | Structured JSON output, then server-side validation of every field (allowed dates, time budget, durations, enums, topic names, sizes); control characters stripped and lengths capped; one controlled retry; nothing saved on failure. AI text is rendered as text by React and never executed or used in queries. Adjustment previews are stored server-side, so clients cannot submit their own "AI" content. |
| Abuse and cost | Per-user hourly limiter on create, regenerate and adjust (`AI_RATE_LIMIT_PER_HOUR`); admin daily quota and on/off switch (`platform_settings.ai`); one running job per plan; plan, topic and session limits. |
| Logging and privacy | `ai_usage` stores metadata only (no prompts or responses). AI errors are logged at warn level with codes; prompts and plan content are not logged. The Super Admin sees only aggregates. |
