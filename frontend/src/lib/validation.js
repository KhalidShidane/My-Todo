// Client-side validators mirroring the server rules in docs/API-SPECIFICATION.md.
// Each returns an error message string, or '' when valid.

import { LIMITS } from './constants.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const TAG_RE = /^[a-z0-9][a-z0-9 _-]*$/;

export function validateEmail(value) {
  const v = value.trim();
  if (!v) return 'Email is required.';
  if (v.length > 254 || !EMAIL_RE.test(v)) return 'Enter a valid email address.';
  return '';
}

/** Password policy FR-AUTH-03: 8–72 chars, ≤ 72 UTF-8 bytes, a letter and a digit. */
export function validatePassword(value) {
  if (!value) return 'Password is required.';
  if (value.length < 8) return 'Use at least 8 characters.';
  if (value.length > 72 || new TextEncoder().encode(value).length > 72) return 'Use at most 72 characters.';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Include at least one letter and one number.';
  return '';
}

/** 0–4 strength score for the strength meter (guidance only, not a rule). */
export function passwordStrength(value) {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (value.length >= 12) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) score += 1;
  return score;
}

export function validateName(value) {
  const v = value.trim();
  if (!v) return 'Name is required.';
  if (v.length < LIMITS.name.min) return `Use at least ${LIMITS.name.min} characters.`;
  if (v.length > LIMITS.name.max) return `Use at most ${LIMITS.name.max} characters.`;
  return '';
}

export function validateRequiredText(value, label, max, min = 1) {
  const v = (value ?? '').trim();
  if (v.length < min) return `${label} is required.`;
  if (v.length > max) return `${label} must be ${max} characters or fewer.`;
  return '';
}

export const validateMaxLength = (value, label, max) =>
  (value ?? '').length > max ? `${label} must be ${max} characters or fewer.` : '';

export const validateHexColor = (value) => (HEX_RE.test(value) ? '' : 'Use a hex colour like #4F46E5.');

/** Parses a comma-separated tag string into normalised tags; returns { tags, error }. */
export function parseTags(input) {
  const tags = [...new Set(input.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean))];
  if (tags.length > LIMITS.tags) return { tags, error: `Use at most ${LIMITS.tags} tags.` };
  const bad = tags.find((t) => t.length > LIMITS.tagLength || !TAG_RE.test(t));
  if (bad) return { tags, error: `"${bad}" is not a valid tag (letters, numbers, spaces, - and _; max ${LIMITS.tagLength}).` };
  return { tags, error: '' };
}

/** Returns true when an errors object contains no messages. */
export const isValid = (errors) => Object.values(errors).every((e) => !e);

/** Same-origin relative redirect only (prevents open redirects — FRONTEND-ARCHITECTURE §4.3). */
export function safeRedirect(target, fallback) {
  if (typeof target !== 'string' || !target.startsWith('/') || target.startsWith('//') || target.startsWith('/\\')) {
    return fallback;
  }
  return target;
}
