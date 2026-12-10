import { z } from 'zod';
import { isValidTimeZone, parseDateKey } from '../utils/dates.js';

// Shared Zod building blocks (docs/BACKEND-ARCHITECTURE.md §10).

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id.');
export const objectIdOrNone = z.union([objectId, z.literal('none')]);
export const nullableObjectId = objectId.nullable();

export const localDate = z.string().refine((v) => parseDateKey(v) !== null, 'Must be a date in YYYY-MM-DD format.');
export const isoDateTime = z.string().refine((v) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(v) && !Number.isNaN(Date.parse(v)), 'Must be an ISO 8601 date-time with a time zone.');
export const timezone = z.string().max(64).refine(isValidTimeZone, 'Must be a valid IANA time zone.');
export const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Use a hex colour like #4F46E5.').transform((v) => v.toUpperCase());
export const booleanString = z.enum(['true', 'false']).transform((v) => v === 'true');
export const searchQuery = z.string().trim().min(1).max(100);

/** Password policy FR-AUTH-03: 8–72 characters, ≤ 72 UTF-8 bytes, at least one letter and one digit. */
export const password = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Use at most 72 characters.')
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Use at most 72 bytes.')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include at least one letter and one number.');

export const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address.');

export const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

/** Comma-separated list of values from an allowlist (OR within a filter). */
export const csvEnum = (values, max = values.length) =>
  z
    .string()
    .transform((v) => [...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))])
    .refine((list) => list.length <= max && list.every((x) => values.includes(x)), `Allowed values: ${values.join(', ')}.`);

/** `sort` parameter: up to 2 comma-separated fields from an allowlist, optional "-" prefix. */
export const sortParam = (allowed) =>
  z
    .string()
    .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean))
    .refine((list) => list.length >= 1 && list.length <= 2 && list.every((f) => allowed.includes(f.replace(/^-/, ''))), `Sort by: ${allowed.join(', ')}.`);

export const idParam = (name) => z.object({ [name]: objectId }).strict();

/** PATCH bodies must contain at least one field. */
export const nonEmpty = (schema) => schema.refine((o) => Object.keys(o).length > 0, 'Provide at least one field to update.');
