// Pure helpers for the AI Study Planner (no React, no aliases) so they run under `node --test`.
// Rules mirror backend/src/services/studyPlanner/planMath.js and the /study-plans validators.

export const MAX_TOPICS = 40;
export const MAX_PLAN_DAYS = 120;

export const KNOWLEDGE_LEVELS = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];
export const LEARNING_GOALS = [
  { value: 'pass', label: 'Pass the exam' },
  { value: 'high_grade', label: 'Achieve a high grade' },
  { value: 'master', label: 'Master the subject' },
  { value: 'upcoming_exam', label: 'Prepare for an upcoming exam' },
  { value: 'custom', label: 'Custom goal' },
];
export const PREFERRED_TIMES = [
  { value: '', label: 'No preference' },
  { value: 'morning', label: 'Morning' },
  { value: 'afternoon', label: 'Afternoon' },
  { value: 'evening', label: 'Evening' },
  { value: 'night', label: 'Night' },
  { value: 'flexible', label: 'Flexible' },
];
export const DIFFICULTIES = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];
export const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];
export const SESSION_TYPES = [
  { value: 'learning', label: 'Learning' },
  { value: 'practice', label: 'Practice' },
  { value: 'revision', label: 'Revision' },
  { value: 'quiz', label: 'Quiz' },
  { value: 'mock_exam', label: 'Mock exam' },
];
export const SESSION_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'completed', label: 'Completed' },
];
export const TOPIC_STATUS_LABELS = { not_started: 'Not started', in_progress: 'In progress', completed: 'Completed' };
export const PLAN_STATUS_LABELS = { draft: 'Draft', active: 'Active', completed: 'Completed', archived: 'Archived' };
export const WEEKDAYS = [
  { value: 1, short: 'Mon', label: 'Monday' },
  { value: 2, short: 'Tue', label: 'Tuesday' },
  { value: 3, short: 'Wed', label: 'Wednesday' },
  { value: 4, short: 'Thu', label: 'Thursday' },
  { value: 5, short: 'Fri', label: 'Friday' },
  { value: 6, short: 'Sat', label: 'Saturday' },
  { value: 0, short: 'Sun', label: 'Sunday' },
];

export const labelOf = (list, value) => list.find((x) => x.value === value)?.label ?? value;

const DAY_MS = 86_400_000;
const parseKey = (key) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key ?? '')) return null;
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 ? date : null;
};
export const addDaysToKey = (key, days) => new Date(parseKey(key).getTime() + days * DAY_MS).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((parseKey(a) - parseKey(b)) / DAY_MS);
export const weekdayOf = (key) => parseKey(key).getUTCDay();

/** Local "today" as YYYY-MM-DD. */
export function todayKey(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Study dates between start and the day before the exam on the selected weekdays. */
export function studyDates(startDate, examDate, studyDays) {
  if (!parseKey(startDate) || !parseKey(examDate) || examDate <= startDate) return [];
  const days = new Set(studyDays);
  const out = [];
  for (let key = startDate; key < examDate && out.length <= 366; key = addDaysToKey(key, 1)) if (days.has(weekdayOf(key))) out.push(key);
  return out;
}

export function formatMinutes(total) {
  const minutes = Math.max(0, Math.round(total ?? 0));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Capacity summary shown before generating. */
export function estimatePlan({ startDate, examDate, studyDays, dailyMinutes, topics }) {
  const dates = studyDates(startDate, examDate, studyDays);
  const minutes = dates.length * (Number(dailyMinutes) || 0);
  const topicCount = topics.filter((t) => t.name.trim()).length;
  return {
    calendarDays: parseKey(startDate) && parseKey(examDate) ? Math.max(0, diffDays(examDate, startDate)) : 0,
    studyDayCount: dates.length,
    totalMinutes: minutes,
    minutesPerTopic: topicCount ? Math.floor(minutes / topicCount) : 0,
    tight: topicCount > 0 && minutes / topicCount < 60,
  };
}

/** Client-side validation of the creation form; returns { field: message }. */
export function validatePlanForm(values, today) {
  const errors = {};
  const course = values.courseName.trim();
  if (course.length < 2) errors.courseName = 'Enter the course or subject (at least 2 characters).';
  else if (course.length > 120) errors.courseName = 'Use at most 120 characters.';
  const start = values.startDate || today;
  if (!parseKey(values.examDate)) errors.examDate = 'Choose your exam or target date.';
  else if (values.examDate <= today) errors.examDate = 'The exam date must be after today.';
  else if (values.examDate <= start) errors.examDate = 'The exam date must be after the start date.';
  else if (diffDays(values.examDate, start) > MAX_PLAN_DAYS) errors.examDate = `Plans can cover at most ${MAX_PLAN_DAYS} days.`;
  if (values.startDate && !parseKey(values.startDate)) errors.startDate = 'Choose a valid date.';
  else if (values.startDate && values.startDate < today) errors.startDate = 'The start date cannot be in the past.';
  const names = values.topics.map((t) => t.name.trim()).filter(Boolean);
  const keys = names.map((n) => n.toLowerCase().replace(/\s+/g, ' '));
  if (!names.length) errors.topics = 'Add at least one topic.';
  else if (names.length > MAX_TOPICS) errors.topics = `Add at most ${MAX_TOPICS} topics.`;
  else if (new Set(keys).size !== keys.length) errors.topics = 'Each topic can only be listed once.';
  else if (names.some((n) => n.length > 120)) errors.topics = 'Topic names can be at most 120 characters.';
  const daily = Number(values.dailyMinutes);
  if (!Number.isInteger(daily) || daily < 15 || daily > 720) errors.dailyMinutes = 'Enter between 15 and 720 minutes.';
  if (!values.studyDays.length) errors.studyDays = 'Choose at least one study day.';
  if (values.goal === 'custom' && !values.customGoal.trim()) errors.customGoal = 'Describe your goal.';
  if (values.breakMinutes !== '' && (!Number.isInteger(Number(values.breakMinutes)) || Number(values.breakMinutes) < 0 || Number(values.breakMinutes) > 60)) errors.breakMinutes = 'Enter 0 to 60 minutes.';
  if (!errors.examDate && !errors.studyDays && !errors.startDate && studyDates(start, values.examDate, values.studyDays).length === 0) errors.studyDays = 'None of these days fall before your exam date.';
  if (values.instructions.length > 1000) errors.instructions = 'Use at most 1000 characters.';
  return errors;
}

/** Request body for POST /study-plans from form values. */
export function toCreatePayload(values) {
  const topics = values.topics.map((t) => ({ name: t.name.trim(), description: (t.description ?? '').trim() })).filter((t) => t.name);
  const keep = (list) => list.filter((n) => topics.some((t) => t.name.toLowerCase() === n.toLowerCase()));
  return {
    courseName: values.courseName.trim(),
    examDate: values.examDate,
    ...(values.startDate ? { startDate: values.startDate } : {}),
    topics,
    dailyMinutes: Number(values.dailyMinutes),
    studyDays: values.studyDays,
    knowledgeLevel: values.knowledgeLevel,
    goal: values.goal,
    customGoal: values.goal === 'custom' ? values.customGoal.trim() : '',
    preferredTime: values.preferredTime || null,
    breakMinutes: values.breakMinutes === '' ? null : Number(values.breakMinutes),
    courseDifficulty: values.courseDifficulty || null,
    instructions: values.instructions.trim(),
    completedTopics: keep(values.completedTopics),
    difficultTopics: keep(values.difficultTopics),
  };
}

/** Moves an array item (topic reordering). */
export function moveItem(list, from, to) {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Recomputes progress locally after an optimistic session change (same rules as the API). */
export function recomputeBundle(bundle) {
  const sessions = bundle.sessions;
  const totalMinutes = sessions.reduce((n, s) => n + s.durationMinutes, 0);
  const completed = sessions.filter((s) => s.status === 'completed');
  const completedMinutes = completed.reduce((n, s) => n + s.durationMinutes, 0);
  const topics = bundle.topics.map((t) => {
    const own = sessions.filter((s) => s.topicId === t.id);
    const est = own.reduce((n, s) => n + s.durationMinutes, 0);
    const done = own.filter((s) => s.status === 'completed');
    const doneMinutes = done.reduce((n, s) => n + s.durationMinutes, 0);
    const status = t.manuallyCompleted || (own.length && done.length === own.length) ? 'completed' : own.some((s) => s.status !== 'pending') ? 'in_progress' : 'not_started';
    return { ...t, status, progress: status === 'completed' ? 100 : est ? Math.round((doneMinutes / est) * 100) : 0, estimatedMinutes: est, completedMinutes: doneMinutes, actualMinutes: own.reduce((n, s) => n + (s.actualMinutes ?? 0), 0), sessionCount: own.length, completedSessionCount: done.length };
  });
  const byDate = new Map();
  for (const s of sessions) {
    const day = byDate.get(s.date) ?? { totalMinutes: 0, completedMinutes: 0, sessionCount: 0, completedCount: 0 };
    day.totalMinutes += s.durationMinutes; day.sessionCount += 1;
    if (s.status === 'completed') { day.completedMinutes += s.durationMinutes; day.completedCount += 1; }
    byDate.set(s.date, day);
  }
  return {
    ...bundle,
    topics,
    days: bundle.days.map((d) => ({ ...d, ...(byDate.get(d.date) ?? {}) })),
    progress: {
      ...bundle.progress,
      totalSessions: sessions.length,
      completedSessions: completed.length,
      inProgressSessions: sessions.filter((s) => s.status === 'in_progress').length,
      pendingSessions: sessions.filter((s) => s.status === 'pending').length,
      totalMinutes, completedMinutes, remainingMinutes: totalMinutes - completedMinutes,
      actualMinutes: sessions.reduce((n, s) => n + (s.actualMinutes ?? 0), 0),
      percent: totalMinutes ? Math.round((completedMinutes / totalMinutes) * 100) : 0,
      completedTopics: topics.filter((t) => t.status === 'completed').length,
    },
  };
}
