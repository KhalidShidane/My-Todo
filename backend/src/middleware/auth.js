import { COOKIE_NAMES } from '../config/constants.js';
import { Session } from '../models/Session.js';
import { Tenant } from '../models/Tenant.js';
import { forbidden, unauthenticated } from '../utils/ApiError.js';
import { verifyAccessToken } from '../services/token.service.js';
import { findActiveUserForRequest, touchLastActive } from '../services/user.service.js';

/**
 * Authenticates the request from the HTTP-only access cookie (SECURITY §4):
 * verify signature/iss/aud/exp → load user → reject suspended users and stale token versions.
 * Authorization always uses the role from the database, never from the token.
 */
export async function authenticate(req, _res, next) {
  const token = req.cookies?.[COOKIE_NAMES.access];
  if (!token) throw unauthenticated();

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    throw err.name === 'TokenExpiredError'
      ? unauthenticated('TOKEN_EXPIRED', 'Your session has expired.')
      : unauthenticated('INVALID_TOKEN', 'Your session is invalid. Please sign in again.');
  }

  const [user, session] = await Promise.all([
    findActiveUserForRequest(payload.sub),
    Session.exists({ _id: payload.sid, user: payload.sub, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  if (!user || !session || payload.tv !== user.tokenVersion) throw unauthenticated('INVALID_TOKEN', 'Your session is invalid. Please sign in again.');
  if (user.status === 'suspended') throw forbidden('ACCOUNT_SUSPENDED', 'This account has been suspended.');

  req.user = {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    timezone: user.timezone,
    settings: user.settings,
    tenantId: user.tenantId ? String(user.tenantId) : null,
    sessionId: payload.sid,
  };
  touchLastActive(user);
  next();
}

/** Resolves the tenant from the authenticated account, never from client input. */
export async function tenantContext(req, _res, next) {
  if (!req.user?.tenantId) throw unauthenticated('WORKSPACE_SETUP_REQUIRED', 'This account workspace needs setup. Contact support.');
  const tenant = await Tenant.findOne({ _id: req.user.tenantId, owner: req.user.id });
  if (!tenant) throw unauthenticated('WORKSPACE_SETUP_REQUIRED', 'This account workspace needs setup. Contact support.');
  if (tenant.status !== 'active') throw forbidden('WORKSPACE_SUSPENDED', 'This workspace has been suspended.');
  req.tenant = tenant;
  next();
}

/** Role-based authorization: only the listed roles may continue. */
export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) throw forbidden();
    next();
  };
