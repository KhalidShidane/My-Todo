export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const AVATAR_HUES = [262, 230, 200, 170, 145, 30, 350, 300];

/** Deterministic avatar hue from a name. */
export function avatarHue(name = '') {
  let hash = 0;
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_HUES[hash % AVATAR_HUES.length];
}

export const pluralize = (count, singular, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

export const percent = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** Picks black or white text for a hex background (≥ 4.5:1 where possible). */
export function readableTextColor(hex) {
  const value = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const contrastWhite = 1.05 / (luminance + 0.05);
  const contrastBlack = (luminance + 0.05) / 0.05;
  return contrastWhite >= contrastBlack ? '#ffffff' : '#0b0d12';
}

export function createId(prefix = 'id') {
  const random = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
  return `${prefix}_${random.replace(/-/g, '').slice(0, 16)}`;
}

/** Literal, case-insensitive substring match (no regex, so special characters are safe). */
export const matchesQuery = (text, query) => (text ?? '').toLowerCase().includes(query.trim().toLowerCase());
