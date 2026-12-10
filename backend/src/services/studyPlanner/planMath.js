import { addDaysToKey, diffDaysBetweenKeys, parseDateKey, weekdayOfKey } from '../../utils/dates.js';
import { STUDY_LIMITS } from '../../config/constants.js';

// Pure scheduling and progress calculations for the AI Study Planner. No database access here, so
// every rule the API enforces can be unit tested directly.

const maxKey = (a, b) => (a > b ? a : b);

/** The last day sessions may be scheduled: the day before the exam / target date. */
export const lastStudyDateOf = (examDate) => addDaysToKey(examDate, -1);

/** Study dates from `from` to `to` (inclusive) that fall on the selected weekdays (0 = Sunday). */
export function studyDatesBetween(from, to, studyDays) {
  if (!parseDateKey(from) || !parseDateKey(to) || from > to) return [];
  const days = new Set(studyDays);
  const out = [];
  for (let key = from; key <= to && out.length <= 366; key = addDaysToKey(key, 1)) if (days.has(weekdayOfKey(key))) out.push(key);
  return out;
}

/** Calendar and capacity estimate for the planning form and for validation. */
export function estimateStudy({ startDate, examDate, studyDays, dailyMinutes, topicCount = 0 }) {
  const dates = studyDatesBetween(startDate, lastStudyDateOf(examDate), studyDays);
  const totalMinutes = dates.length * dailyMinutes;
  return {
    calendarDays: Math.max(0, diffDaysBetweenKeys(examDate, startDate)),
    studyDayCount: dates.length,
    totalMinutes,
    minutesPerTopic: topicCount ? Math.floor(totalMinutes / topicCount) : 0,
    firstStudyDate: dates[0] ?? null,
    lastStudyDate: dates.at(-1) ?? null,
  };
}

/**
 * Date and capacity rules that depend on the user's "today". Returns validation details
 * ({ field, message }) so the API can answer 400 with field-level messages.
 */
export function feasibilityIssues(inputs, todayKey) {
  const issues = [];
  const startDate = inputs.startDate ?? todayKey;
  if (startDate < todayKey) issues.push({ field: 'startDate', message: 'The start date cannot be in the past.' });
  if (inputs.examDate <= todayKey) issues.push({ field: 'examDate', message: 'The exam date must be after today.' });
  if (inputs.examDate <= startDate) issues.push({ field: 'examDate', message: 'The exam date must be after the start date.' });
  if (diffDaysBetweenKeys(inputs.examDate, startDate) > STUDY_LIMITS.maxPlanDays) issues.push({ field: 'examDate', message: `Plans can cover at most ${STUDY_LIMITS.maxPlanDays} days. Choose a closer target date or a later start date.` });
  if (!issues.length) {
    const estimate = estimateStudy({ ...inputs, startDate });
    if (estimate.studyDayCount === 0) issues.push({ field: 'studyDays', message: 'None of your study days fall before the exam date. Add study days or move the exam date.' });
  }
  return issues;
}

/** Topic status/progress derived from its sessions; a manual completion always wins. */
export function topicProgress(topic, sessions) {
  const own = sessions.filter((s) => String(s.topic ?? '') === String(topic._id ?? topic.id));
  const estimatedMinutes = own.reduce((sum, s) => sum + s.durationMinutes, 0);
  const completed = own.filter((s) => s.status === 'completed');
  const completedMinutes = completed.reduce((sum, s) => sum + s.durationMinutes, 0);
  const actualMinutes = own.reduce((sum, s) => sum + (s.actualMinutes ?? 0), 0);
  let status = 'not_started';
  if (topic.manuallyCompleted || (own.length > 0 && completed.length === own.length)) status = 'completed';
  else if (own.some((s) => s.status !== 'pending')) status = 'in_progress';
  const progress = status === 'completed' ? 100 : estimatedMinutes ? Math.round((completedMinutes / estimatedMinutes) * 100) : 0;
  return { status, progress, estimatedMinutes, completedMinutes, actualMinutes, sessionCount: own.length, completedSessionCount: completed.length };
}

/** Plan-level progress, weighted by planned minutes so a 90-minute session counts more than a 10-minute one. */
export function planProgress(sessions, topics = []) {
  const totalMinutes = sessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const completed = sessions.filter((s) => s.status === 'completed');
  const completedMinutes = completed.reduce((sum, s) => sum + s.durationMinutes, 0);
  const topicStates = topics.map((t) => topicProgress(t, sessions));
  return {
    totalSessions: sessions.length,
    completedSessions: completed.length,
    inProgressSessions: sessions.filter((s) => s.status === 'in_progress').length,
    pendingSessions: sessions.filter((s) => s.status === 'pending').length,
    totalMinutes,
    completedMinutes,
    remainingMinutes: totalMinutes - completedMinutes,
    actualMinutes: sessions.reduce((sum, s) => sum + (s.actualMinutes ?? 0), 0),
    percent: totalMinutes ? Math.round((completedMinutes / totalMinutes) * 100) : 0,
    totalTopics: topics.length,
    completedTopics: topicStates.filter((t) => t.status === 'completed').length,
  };
}

/** Next session to work on: the earliest unfinished one today or later (in-progress first on the same day). */
export function nextSessionOf(sessions, todayKey) {
  const rank = (s) => (s.status === 'in_progress' ? 0 : 1);
  return sessions
    .filter((s) => s.status !== 'completed' && s.date >= todayKey)
    .sort((a, b) => a.date.localeCompare(b.date) || rank(a) - rank(b) || a.order - b.order)[0] ?? null;
}

/**
 * Moves missed (pending, dated before today) sessions to the next study days that still have room
 * within the daily time budget. Sessions keep their relative order. When the remaining days are full,
 * a session goes to the least-loaded day and is counted as overflow so the UI can suggest an
 * AI adjustment.
 * @returns {{ moves: Array<{ id: string, from: string, to: string }>, overflow: number, unplaced: number }}
 */
export function rescheduleMissed(sessions, { todayKey, startDate, examDate, studyDays, dailyMinutes }) {
  const missed = sessions.filter((s) => s.status === 'pending' && s.date < todayKey).sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
  const dates = studyDatesBetween(maxKey(todayKey, startDate), lastStudyDateOf(examDate), studyDays);
  if (!missed.length) return { moves: [], overflow: 0, unplaced: 0 };
  if (!dates.length) return { moves: [], overflow: 0, unplaced: missed.length };
  const load = new Map(dates.map((d) => [d, 0]));
  for (const s of sessions) if (s.status !== 'completed' && load.has(s.date)) load.set(s.date, load.get(s.date) + s.durationMinutes);
  const moves = [];
  let overflow = 0;
  for (const session of missed) {
    let target = dates.find((d) => load.get(d) + session.durationMinutes <= dailyMinutes);
    if (!target) {
      overflow += 1;
      target = dates.reduce((best, d) => (load.get(d) < load.get(best) ? d : best), dates[0]);
    }
    load.set(target, load.get(target) + session.durationMinutes);
    moves.push({ id: String(session._id ?? session.id), from: session.date, to: target });
  }
  return { moves, overflow, unplaced: 0 };
}

/**
 * Study consistency over a window: of the past study days that had sessions scheduled, how many
 * had all of them completed, plus how many distinct days any session was completed.
 */
export function consistencyOf(sessions, { todayKey, days = 14, completedDateKeys = [] }) {
  const from = addDaysToKey(todayKey, -days);
  const scheduled = new Map();
  for (const s of sessions) {
    if (s.date < from || s.date >= todayKey) continue;
    const entry = scheduled.get(s.date) ?? { total: 0, done: 0 };
    entry.total += 1;
    if (s.status === 'completed') entry.done += 1;
    scheduled.set(s.date, entry);
  }
  const scheduledDays = scheduled.size;
  const onTrackDays = [...scheduled.values()].filter((e) => e.done === e.total).length;
  const activeDays = new Set(completedDateKeys.filter((k) => k >= from && k <= todayKey)).size;
  return { windowDays: days, scheduledDays, onTrackDays, activeDays, percent: scheduledDays ? Math.round((onTrackDays / scheduledDays) * 100) : null };
}
