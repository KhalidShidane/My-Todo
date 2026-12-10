import { randomUUID } from 'node:crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { getConfig } from '../config/env.js';
import { ApiError, forbidden, validationError } from '../utils/ApiError.js';
import { sha256 } from '../utils/http.js';
import { COOKIE_NAMES } from '../config/constants.js';

/** Propagates a valid incoming X-Request-Id or creates one. */
export function requestId(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && /^[0-9a-f-]{36}$/i.test(incoming) ? incoming : randomUUID();
  res.set('X-Request-Id', req.id);
  next();
}

/** Authenticated/API responses must never be cached (SECURITY §14.1). */
export function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  res.set('Pragma', 'no-cache');
  next();
}

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defence (SECURITY §7): unsafe methods must come from an allowlisted Origin (or Referer).
 * Headerless non-browser requests are allowed only when they carry no authentication cookies.
 */
export function verifyOrigin(req, _res, next) {
  if (!UNSAFE.has(req.method)) return next();
  let origin = req.get('origin');
  if (!origin && req.get('referer')) {
    try { origin = new URL(req.get('referer')).origin; }
    catch { return next(forbidden('ORIGIN_NOT_ALLOWED', 'This request was blocked because it came from an unexpected origin.')); }
  }
  if (!origin) {
    const hasAuthCookie = req.cookies?.[COOKIE_NAMES.access] || req.cookies?.[COOKIE_NAMES.refresh];
    return hasAuthCookie ? next(forbidden('ORIGIN_REQUIRED', 'This request must include an allowed origin.')) : next();
  }
  const { CORS_ORIGINS } = getConfig();
  const selfOrigin = `${req.protocol}://${req.get('host')}`;
  if (CORS_ORIGINS.includes(origin) || origin === selfOrigin) return next();
  return next(forbidden('ORIGIN_NOT_ALLOWED', 'This request was blocked because it came from an unexpected origin.'));
}

/** Rejects $-prefixed or dotted keys anywhere in the body (NoSQL operator injection, defence in depth). */
export function rejectOperatorKeys(req, _res, next) {
  const bad = [];
  const walk = (value, path) => {
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}.${i}`));
    else if (value && typeof value === 'object') {
      for (const key of Object.keys(value)) {
        if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor') bad.push(path ? `${path}.${key}` : key);
        else walk(value[key], path ? `${path}.${key}` : key);
      }
    }
  };
  walk(req.body, '');
  if (bad.length) return next(validationError(bad.map((field) => ({ field, message: 'Field names may not start with "$" or contain ".".' }))));
  return next();
}

/** Requires application/json for requests that carry a body. */
export function requireJson(req, _res, next) {
  const hasBody = Number(req.get('content-length') ?? 0) > 0 || req.get('transfer-encoding');
  if (UNSAFE.has(req.method) && hasBody && !req.is('application/json')) {
    return next(new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send the request body as application/json.'));
  }
  return next();
}

// ---------------------------------------------------------------- Rate limiters (API-SPECIFICATION §2.13)
function limiter({ windowMs, limit, code = 'RATE_LIMITED', message, keyGenerator, skipSuccessfulRequests = false, skip }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
    skip: (req, res) => !getConfig().RATE_LIMIT_ENABLED || (skip ? skip(req, res) : false),
    handler: (req, _res, next) => next(new ApiError(429, code, message ?? 'Too many requests. Please try again later.')),
  });
}

const MIN = 60_000;
const emailKey = (req) => `email:${sha256(String(req.body?.email ?? '').trim().toLowerCase())}`;
const userKey = (req) => `user:${req.user?.id ?? ipKeyGenerator(req.ip)}`;

export const limiters = {
  global: limiter({ windowMs: 15 * MIN, limit: 600, skip: (req) => req.path.endsWith('/health') }),
  login: limiter({ windowMs: 15 * MIN, limit: 10, message: 'Too many sign-in attempts. Please wait a few minutes and try again.' }),
  /** Failure-only, keyed by email hash — applies identically to unknown emails (no enumeration). */
  loginPerEmail: limiter({
    windowMs: 15 * MIN,
    limit: 5,
    code: 'TOO_MANY_ATTEMPTS',
    message: 'Too many failed attempts. Please wait 15 minutes or reset your password.',
    keyGenerator: emailKey,
    skipSuccessfulRequests: true,
  }),
  register: limiter({ windowMs: 60 * MIN, limit: 5, message: 'Too many sign-ups from this network. Please try again later.' }),
  forgotPerIp: limiter({ windowMs: 60 * MIN, limit: 5 }),
  reset: limiter({ windowMs: 60 * MIN, limit: 10 }),
  refresh: limiter({ windowMs: 15 * MIN, limit: 60 }),
  passwordChange: limiter({ windowMs: 15 * MIN, limit: 5, keyGenerator: userKey }),
  accountDelete: limiter({ windowMs: 60 * MIN, limit: 5, keyGenerator: userKey }),
  exportData: limiter({ windowMs: 24 * 60 * MIN, limit: 3, keyGenerator: userKey }),
  /** AI generation endpoints (create / regenerate / adjust), per user. Admin daily quotas apply on top. */
  ai: limiter({ windowMs: 60 * MIN, limit: () => getConfig().AI_RATE_LIMIT_PER_HOUR ?? 20, keyGenerator: userKey, code: 'AI_RATE_LIMITED', message: 'You have made too many AI requests. Please wait a while and try again.' }),
};
