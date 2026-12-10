import jwt from 'jsonwebtoken';
import { randomToken, sha256 } from '../utils/http.js';
import { getConfig } from '../config/env.js';

export const hashToken = sha256;
export const createOpaqueToken = randomToken;
export function signAccessToken(user, sessionId) {
  const c = getConfig();
  return jwt.sign({ tv: user.tokenVersion, sid: String(sessionId) }, c.JWT_ACCESS_SECRET, {
    subject: String(user._id), issuer: c.JWT_ISSUER, audience: c.JWT_AUDIENCE,
    algorithm: 'HS256', expiresIn: c.ACCESS_TOKEN_TTL_SECONDS,
  });
}
export function verifyAccessToken(token) {
  const c = getConfig();
  try { return jwt.verify(token, c.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: c.JWT_ISSUER, audience: c.JWT_AUDIENCE }); }
  catch (error) {
    if (c.JWT_ACCESS_SECRET_PREVIOUS) return jwt.verify(token, c.JWT_ACCESS_SECRET_PREVIOUS, { algorithms: ['HS256'], issuer: c.JWT_ISSUER, audience: c.JWT_AUDIENCE });
    throw error;
  }
}
