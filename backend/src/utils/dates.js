// Time-zone helpers using only Intl (no dependency). Instants are stored in UTC; day boundaries
// are computed in the user's IANA time zone (docs ADR-11, BR-10).

const formatters = new Map();
function partsFormatter(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(
      timeZone,
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    );
  }
  return formatters.get(timeZone);
}

export function isValidTimeZone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in a zone. */
export function zonedParts(date, timeZone) {
  const parts = Object.fromEntries(partsFormatter(timeZone).formatToParts(date).map((p) => [p.type, p.value]));
  return { year: +parts.year, month: +parts.month, day: +parts.day, hour: +parts.hour, minute: +parts.minute, second: +parts.second };
}

/** Offset (ms) of a zone at an instant: local wall time − UTC. */
function offsetAt(date, timeZone) {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Converts a wall-clock time in a zone to a UTC Date. Handles DST by re-checking the offset.
 * Non-existent local times (spring-forward gap) resolve to the later valid instant.
 */
export function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0, second = 0, ms = 0 }, timeZone) {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  let utc = wall - offsetAt(new Date(wall), timeZone);
  const second2 = wall - offsetAt(new Date(utc), timeZone);
  if (second2 !== utc) utc = second2;
  return new Date(utc);
}

/** 'YYYY-MM-DD' → { year, month, day } or null when not a real date. */
export function parseDateKey(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '');
  if (!m) return null;
  const [year, month, day] = [+m[1], +m[2], +m[3]];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return { year, month, day };
}

/** Start (00:00:00.000) of a local date in a zone, as a UTC Date. */
export const startOfLocalDate = (key, tz) => zonedTimeToUtc({ ...parseDateKey(key), hour: 0 }, tz);
/** End (23:59:59.999) of a local date in a zone, as a UTC Date. */
export const endOfLocalDate = (key, tz) => zonedTimeToUtc({ ...parseDateKey(key), hour: 23, minute: 59, second: 59, ms: 999 }, tz);

/** Local date key of an instant in a zone. */
export function toDateKey(date, tz) {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Adds calendar days to a date key. */
export function addDaysToKey(key, days) {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return d.toISOString().slice(0, 10);
}

export const diffDaysBetweenKeys = (a, b) => {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  return Math.round((Date.UTC(pa.year, pa.month - 1, pa.day) - Date.UTC(pb.year, pb.month - 1, pb.day)) / 86_400_000);
};

/** Day of week (0 = Sunday) of a date key. */
export const weekdayOfKey = (key) => {
  const { year, month, day } = parseDateKey(key);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
};

export function startOfWeekKey(key, weekStartsOn = 1) {
  return addDaysToKey(key, -((weekdayOfKey(key) - weekStartsOn + 7) % 7));
}

/** Boundaries of "today" for a user. */
export function todayRange(tz, now = new Date()) {
  const key = toDateKey(now, tz);
  return { key, start: startOfLocalDate(key, tz), end: endOfLocalDate(key, tz) };
}
