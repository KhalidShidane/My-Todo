// Pure task query helpers — the client-side equivalent of GET /tasks semantics
// (docs/API-SPECIFICATION.md §8.1): views, AND-combined filters, OR within a filter, sorting.

import { createSelector } from '@reduxjs/toolkit';
import { PRIORITY_RANK, PRIORITIES, TASK_STATUSES } from '@/lib/constants';
import { addDays, addMonths, endOfDay, startOfDay, startOfMonth, startOfWeek, toDate, toDateKey } from '@/lib/dates';
import { matchesQuery, percent } from '@/lib/format';

export const isOpen = (task) => task.status !== 'completed';

export const isOverdue = (task, now = new Date()) =>
  isOpen(task) && Boolean(task.dueDate) && toDate(task.dueDate) < now;

export const isDueToday = (task, now = new Date()) =>
  Boolean(task.dueDate) && toDateKey(task.dueDate) === toDateKey(now);

/** Applies a named view (all | today | overdue | upcoming | completed). */
export function inView(task, view, now = new Date(), upcomingDays = 7) {
  switch (view) {
    case 'today':
      return isOpen(task) && isDueToday(task, now);
    case 'overdue':
      return isOverdue(task, now);
    case 'upcoming': {
      if (!isOpen(task) || !task.dueDate) return false;
      const due = toDate(task.dueDate);
      return due > endOfDay(now) && due <= endOfDay(addDays(now, upcomingDays));
    }
    case 'completed':
      return task.status === 'completed';
    default:
      return true;
  }
}

/** Due-date preset filter values used by the filter toolbar. */
export function inDuePreset(task, preset, now = new Date()) {
  if (!preset) return true;
  if (preset === 'none') return !task.dueDate;
  if (!task.dueDate) return false;
  const due = toDate(task.dueDate);
  switch (preset) {
    case 'overdue':
      return isOverdue(task, now);
    case 'today':
      return isDueToday(task, now);
    case 'week':
      return due >= startOfWeek(now) && due <= endOfDay(addDays(startOfWeek(now), 6));
    case 'next7':
      return due >= startOfDay(now) && due <= endOfDay(addDays(now, 7));
    default:
      return true;
  }
}

/**
 * @param {Array} tasks
 * @param {{ q?, view?, status?: string[], priority?: string[], projectId?, due?, sort? }} params
 */
export function queryTasks(tasks, params = {}, now = new Date(), relations = {}) {
  const { q = '', view = 'all', status = [], priority = [], projectId = '', date = '', due = '', sort = '' } = params;
  const query = q.trim();
  const result = tasks.filter((t) => {
    if (!inView(t, view, now)) return false;
    const projectName = relations.projects?.find((p) => p.id === t.projectId)?.name;
    if (query && !matchesQuery(t.title, query) && !matchesQuery(t.description, query) && !t.tags?.some((tag) => matchesQuery(tag, query)) && !matchesQuery(projectName ?? '', query)) return false;
    if (status.length && !status.includes(t.status)) return false;
    if (priority.length && !priority.includes(t.priority)) return false;
    if (projectId && (projectId === 'none' ? t.projectId : t.projectId !== projectId)) return false;
    const taskDay = t.dueDate ? toDateKey(t.dueDate) : t.createdAt ? toDateKey(t.createdAt) : '';
    if (date && taskDay !== date) return false;
    if (!inDuePreset(t, due, now)) return false;
    return true;
  });
  return sortTasks(result, sort || defaultSortFor(view));
}

export const defaultSortFor = (view) =>
  ({ today: 'dueDate', overdue: 'dueDate', upcoming: 'dueDate', completed: '-completedAt' })[view] ?? '-createdAt';

/** Sorts by one key; '-' prefix = descending. Tasks without a due date sort last (FR-SRCH-09). */
export function sortTasks(tasks, sort = '-createdAt') {
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  const dir = desc ? -1 : 1;
  const value = (t) => {
    switch (key) {
      case 'priority':
        return PRIORITY_RANK[t.priority];
      case 'title':
        return t.title.toLowerCase();
      case 'dueDate':
        return t.dueDate ? toDate(t.dueDate).getTime() : null;
      case 'completedAt':
        return t.completedAt ? toDate(t.completedAt).getTime() : null;
      default:
        return toDate(t[key] ?? t.createdAt).getTime();
    }
  };
  return [...tasks].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === vb) return a.id < b.id ? -1 : 1;
    if (va === null) return 1;
    if (vb === null) return -1;
    return (va < vb ? -1 : 1) * dir;
  });
}

/** Groups tasks by local date key of a field, ordered by key. */
export function groupByDay(tasks, field = 'dueDate', descending = false) {
  const groups = new Map();
  for (const t of tasks) {
    const key = t[field] ? toDateKey(t[field]) : 'none';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : (a < b ? -1 : 1) * (descending ? -1 : 1)))
    .map(([key, items]) => ({ key, items }));
}

export function taskStats(tasks, now = new Date()) {
  const total = tasks.length;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const todo = tasks.filter((t) => t.status === 'todo').length;
  const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;
  const dueToday = tasks.filter((t) => isOpen(t) && isDueToday(t, now)).length;
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);
  const completedThisWeek = tasks.filter((t) => t.completedAt && toDate(t.completedAt) >= weekStart).length;
  const completedThisMonth = tasks.filter((t) => t.completedAt && toDate(t.completedAt) >= monthStart).length;
  const completedToday = tasks.filter((t) => t.completedAt && toDateKey(t.completedAt) === toDateKey(now)).length;
  return { total, completed, todo, inProgress, open: todo + inProgress, overdue, overdueRate: percent(overdue, total), dueToday, completedThisWeek, completedThisMonth, completedToday, completionRate: percent(completed, total) };
}

/** Consecutive days (ending today or yesterday) with at least one completion. */
export function currentStreak(tasks, now = new Date()) {
  const days = new Set(tasks.filter((t) => t.completedAt).map((t) => toDateKey(t.completedAt)));
  let cursor = days.has(toDateKey(now)) ? now : addDays(now, -1);
  let streak = 0;
  while (days.has(toDateKey(cursor))) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function priorityDistribution(tasks) {
  return PRIORITIES.map((p) => ({ key: p, count: tasks.filter((t) => t.priority === p).length }));
}

export function statusDistribution(tasks) {
  return TASK_STATUSES.map((s) => ({ key: s, count: tasks.filter((t) => t.status === s).length }));
}

export function projectProgress(tasks, projectId) {
  const own = tasks.filter((t) => t.projectId === projectId);
  const completed = own.filter((t) => t.status === 'completed').length;
  return {
    totalTasks: own.length,
    completedTasks: completed,
    openTasks: own.length - completed,
    overdueTasks: own.filter((t) => isOverdue(t)).length,
    percent: percent(completed, own.length),
  };
}

/** Productivity buckets from persisted timestamps, retaining periods with no activity. */
export function productivitySeries(tasks, granularity = 'day', count = 7, weekStartsOn = 1, now = new Date(), range = null) {
  const periods = [];
  if (range?.from && range?.to) {
    const from = new Date(`${range.from}T00:00:00`), to = new Date(`${range.to}T00:00:00`);
    const start = granularity === 'week' ? startOfWeek(from, weekStartsOn) : granularity === 'month' ? startOfMonth(from) : from;
    for (let date = start; date <= to && periods.length < 100; date = granularity === 'day' ? addDays(date, 1) : granularity === 'week' ? addDays(date, 7) : addMonths(date, 1)) {
      periods.push({ period: toDateKey(date), label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), created: 0, completed: 0 });
    }
  } else {
    for (let i = count - 1; i >= 0; i -= 1) {
      const start = granularity === 'day' ? startOfDay(addDays(now, -i)) : granularity === 'week' ? startOfWeek(addDays(now, -7 * i), weekStartsOn) : startOfMonth(addMonths(now, -i));
      periods.push({ period: toDateKey(start), label: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), created: 0, completed: 0 });
    }
  }
  const bucketKey = (date) => {
    const d = toDate(date);
    return toDateKey(granularity === 'day' ? startOfDay(d) : granularity === 'week' ? startOfWeek(d, weekStartsOn) : startOfMonth(d));
  };
  const byKey = new Map(periods.map((p) => [p.period, p]));
  for (const task of tasks) {
    const created = byKey.get(bucketKey(task.createdAt)); if (created) created.created += 1;
    if (task.completedAt) { const completed = byKey.get(bucketKey(task.completedAt)); if (completed) completed.completed += 1; }
  }
  return periods;
}

export function completionInsights(tasks) {
  const completed = tasks.filter((task) => task.completedAt), due = completed.filter((task) => task.dueDate);
  const durations = completed.map((task) => (toDate(task.completedAt) - toDate(task.createdAt)) / 3_600_000).filter((n) => n >= 0);
  const days = [...new Set(completed.map((task) => toDateKey(task.completedAt)))].sort();
  let longest = 0, streak = 0, previous = null;
  for (const day of days) { streak = previous && toDateKey(addDays(new Date(`${previous}T12:00:00`), 1)) === day ? streak + 1 : 1; longest = Math.max(longest, streak); previous = day; }
  return {
    onTimeRate: due.length ? Math.round(due.filter((task) => toDate(task.completedAt) <= toDate(task.dueDate)).length * 100 / due.length) : null,
    avgCompletionHours: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    longestStreakDays: longest,
  };
}

// ---------- Memoised selectors ----------
export const selectTasks = (state) => state.tasks;
export const selectTaskById = (state, id) => state.tasks.find((t) => t.id === id) ?? null;
export const selectTaskStats = createSelector([selectTasks], (tasks) => taskStats(tasks));
export const selectTodayCount = createSelector([selectTasks], (tasks) => tasks.filter((t) => isOpen(t) && isDueToday(t)).length);
export const selectOverdueCount = createSelector([selectTasks], (tasks) => tasks.filter((t) => isOverdue(t)).length);
