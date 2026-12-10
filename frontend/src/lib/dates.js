// Small, dependency-free date helpers working in the browser's local time zone.
// (The production app will use the user's profile time zone — docs ADR-11.)

const DAY_MS = 86_400_000;

export const toDate = (value) => (value instanceof Date ? new Date(value.getTime()) : new Date(value));

export function startOfDay(value) {
  const d = toDate(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(value) {
  const d = toDate(value);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function addDays(value, days) {
  const d = toDate(value);
  d.setDate(d.getDate() + days);
  return d;
}

export function addMonths(value, months) {
  const d = toDate(value);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

/** @param {0|1} weekStartsOn 0 = Sunday, 1 = Monday */
export function startOfWeek(value, weekStartsOn = 1) {
  const d = startOfDay(value);
  const diff = (d.getDay() - weekStartsOn + 7) % 7;
  return addDays(d, -diff);
}

export const startOfMonth = (value) => {
  const d = startOfDay(value);
  d.setDate(1);
  return d;
};

export const isSameDay = (a, b) => toDateKey(a) === toDateKey(b);
export const isSameMonth = (a, b) => {
  const x = toDate(a);
  const y = toDate(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth();
};
export const isToday = (value) => isSameDay(value, new Date());

export function differenceInCalendarDays(a, b) {
  return Math.round((startOfDay(a).getTime() - startOfDay(b).getTime()) / DAY_MS);
}

/** Local YYYY-MM-DD key. */
export function toDateKey(value) {
  const d = toDate(value);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Parses a local YYYY-MM-DD key into a Date at local midnight (invalid → null). */
export function fromDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key ?? '')) return null;
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getMonth() === m - 1 ? date : null;
}

/** Value for <input type="time"> from a Date. */
export function toTimeValue(value) {
  const d = toDate(value);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * Builds a due date from form values. Date only → end of that local day with allDay = true (BR-11).
 * @returns {{ dueDate: string|null, allDay: boolean }}
 */
export function buildDueDate(dateKey, time) {
  const base = fromDateKey(dateKey);
  if (!base) return { dueDate: null, allDay: false };
  if (!time) return { dueDate: endOfDay(base).toISOString(), allDay: true };
  const [h, m] = time.split(':').map(Number);
  base.setHours(h, m, 0, 0);
  return { dueDate: base.toISOString(), allDay: false };
}

/** 42 dates (6 weeks) for a month grid. */
export function monthGrid(value, weekStartsOn = 1) {
  const start = startOfWeek(startOfMonth(value), weekStartsOn);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function weekDays(value, weekStartsOn = 1) {
  const start = startOfWeek(value, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function weekdayLabels(weekStartsOn = 1, style = 'short') {
  const base = startOfWeek(new Date(2026, 0, 5), weekStartsOn); // any week
  const fmt = new Intl.DateTimeFormat('en-US', { weekday: style });
  return Array.from({ length: 7 }, (_, i) => fmt.format(addDays(base, i)));
}

/** Formats a date according to the user's date-format preference. */
export function formatDate(value, pref = 'medium') {
  if (!value) return '';
  const d = toDate(value);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  switch (pref) {
    case 'dmy':
      return `${dd}/${mm}/${d.getFullYear()}`;
    case 'mdy':
      return `${mm}/${dd}/${d.getFullYear()}`;
    case 'iso':
      return toDateKey(d);
    default:
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
}

export function formatTime(value, timeFormat = '24h') {
  return toDate(value).toLocaleTimeString('en-US', {
    hour: timeFormat === '24h' ? '2-digit' : 'numeric',
    minute: '2-digit',
    hour12: timeFormat === '12h',
  });
}

export const formatMonthYear = (value) =>
  toDate(value).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export const formatLongDate = (value) =>
  toDate(value).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

export const formatDayHeading = (value) =>
  toDate(value).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });

/** "Today", "Tomorrow", "Yesterday", weekday within a week, else short date. */
export function formatRelativeDay(value, pref = 'medium') {
  const diff = differenceInCalendarDays(value, new Date());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return toDate(value).toLocaleDateString('en-US', { weekday: 'long' });
  return formatDate(value, pref);
}

const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "5 minutes ago", "in 2 days". */
export function formatRelativeTime(value) {
  const seconds = Math.round((toDate(value).getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(seconds, 'second');
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(seconds / 86400), 'day');
  return rtf.format(Math.round(seconds / (86400 * 30)), 'month');
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
