import { getConfig } from './env.js';
import { COOKIE_NAMES } from './constants.js';

// Cookie strategy — docs/SECURITY-ARCHITECTURE.md §5.

export function accessCookieOptions() {
  const { COOKIE_SECURE, ACCESS_TOKEN_TTL_SECONDS } = getConfig();
  return { httpOnly: true, secure: COOKIE_SECURE, sameSite: 'lax', path: '/api', maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000 };
}

/** Remember me → persistent 30-day cookie; otherwise a browser-session cookie (no maxAge). */
export function refreshCookieOptions(rememberMe) {
  const { COOKIE_SECURE, REFRESH_TOKEN_REMEMBER_TTL_DAYS } = getConfig();
  const base = { httpOnly: true, secure: COOKIE_SECURE, sameSite: 'strict', path: '/api/v1/auth' };
  return rememberMe ? { ...base, maxAge: REFRESH_TOKEN_REMEMBER_TTL_DAYS * 86_400_000 } : base;
}

export function setAuthCookies(res, { accessToken, refreshToken, rememberMe }) {
  res.cookie(COOKIE_NAMES.access, accessToken, accessCookieOptions());
  if (refreshToken) res.cookie(COOKIE_NAMES.refresh, refreshToken, refreshCookieOptions(rememberMe));
}

export function setAccessCookie(res, accessToken) {
  res.cookie(COOKIE_NAMES.access, accessToken, accessCookieOptions());
}

export function clearAuthCookies(res) {
  const { maxAge: _a, ...access } = accessCookieOptions();
  const { maxAge: _r, ...refresh } = refreshCookieOptions(false);
  res.clearCookie(COOKIE_NAMES.access, access);
  res.clearCookie(COOKIE_NAMES.refresh, refresh);
}
