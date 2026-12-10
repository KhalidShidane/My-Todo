// Deterministic historical productivity series (mock). Live distributions are computed from
// the task state instead (see features/tasks/taskQueries.js).

import { addDays, addMonths, startOfDay, startOfMonth, startOfWeek, toDateKey } from '@/lib/dates';

/** Seeded PRNG so the charts look the same on every reload. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function point(rand, base, weekendFactor = 1) {
  const created = Math.max(0, Math.round(base * weekendFactor + (rand() - 0.4) * base * 0.9));
  const completed = Math.max(0, Math.round(created * (0.6 + rand() * 0.45)));
  return { created, completed };
}

/**
 * @param {'day'|'week'|'month'} granularity
 * @param {number} count number of buckets ending with the current one
 */
export function createProductivitySeries(granularity, count, weekStartsOn = 1, now = new Date()) {
  const rand = seeded(granularity === 'day' ? 7 : granularity === 'week' ? 11 : 13);
  const series = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    let start;
    let label;
    let value;
    if (granularity === 'day') {
      start = startOfDay(addDays(now, -i));
      const weekend = [0, 6].includes(start.getDay());
      value = point(rand, 5, weekend ? 0.45 : 1);
      label = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } else if (granularity === 'week') {
      start = startOfWeek(addDays(now, -7 * i), weekStartsOn);
      value = point(rand, 28);
      label = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } else {
      start = startOfMonth(addMonths(now, -i));
      value = point(rand, 110);
      label = start.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
    }
    series.push({ period: toDateKey(start), label, ...value });
  }
  return series;
}

/** Weekly completion rate (%) for the last N weeks. */
export function createCompletionRateSeries(weeks = 8, weekStartsOn = 1, now = new Date()) {
  return createProductivitySeries('week', weeks, weekStartsOn, now).map((p) => ({
    period: p.period,
    label: p.label,
    rate: p.created ? Math.min(100, Math.round((p.completed / p.created) * 100)) : 0,
  }));
}

export const MOCK_COMPLETION_STATS = {
  onTimeRate: 84,
  avgCompletionHours: 31.5,
  longestStreakDays: 11,
};
