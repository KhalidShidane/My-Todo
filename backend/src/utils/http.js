import { createHash, randomBytes } from 'node:crypto';

// ---------- Response envelope (API-SPECIFICATION §2.4) ----------
export const sendSuccess = (res, data, status = 200) => res.status(status).json({ success: true, data });
export const sendCreated = (res, data, location) => {
  if (location) res.location(location);
  return res.status(201).json({ success: true, data });
};
export const sendPaginated = (res, items, meta) => res.status(200).json({ success: true, data: items, meta });
export const sendNoContent = (res) => res.status(204).end();

export function paginationMeta(page, limit, totalItems) {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  return { page, limit, totalItems, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 };
}

// ---------- Crypto ----------
/** 256-bit random token, base64url (43 chars). */
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// ---------- Misc ----------
/** Escapes regex metacharacters so user input matches literally (ReDoS / injection safe). */
export const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 203.0.113.42 → 203.0.113.xxx ; IPv6 keeps the first 3 hextets. */
export function maskIp(ip = '') {
  const clean = ip.replace(/^::ffff:/, '');
  if (clean.includes('.')) return clean.split('.').slice(0, 3).concat('xxx').join('.');
  if (clean.includes(':')) return `${clean.split(':').slice(0, 3).join(':')}:xxxx`;
  return '';
}
