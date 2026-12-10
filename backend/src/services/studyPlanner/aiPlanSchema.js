import { STUDY_DIFFICULTIES, STUDY_LIMITS, STUDY_PRIORITIES, STUDY_SESSION_TYPES } from '../../config/constants.js';
import { nameKeyOf } from '../../models/plugins.js';
import { parseDateKey } from '../../utils/dates.js';

/**
 * JSON schema the AI provider must follow (structured output). Length and range limits that the
 * provider cannot enforce are repeated in descriptions and then enforced by validateAiPlan below:
 * AI output is never trusted until it passes that validation.
 */
const str = (description) => ({ type: 'string', description });
const sessionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'topic', 'description', 'objectives', 'activities', 'durationMinutes', 'type', 'priority'],
  properties: {
    title: str('Specific, actionable session title, at most 120 characters.'),
    topic: str('Exactly one topic name from the provided topic list, or an empty string for a mixed review/assessment session.'),
    description: str('What the student does in this session, at most 300 characters.'),
    objectives: { type: 'array', items: str('Learning objective, at most 140 characters.'), description: '1 to 4 learning objectives.' },
    activities: { type: 'array', items: str('Concrete activity, e.g. "Solve 10 limit problems from chapter 2", at most 140 characters.'), description: '1 to 4 activities.' },
    durationMinutes: { type: 'integer', description: `Whole minutes between ${STUDY_LIMITS.minSessionMinutes} and ${STUDY_LIMITS.maxSessionMinutes}.` },
    type: { type: 'string', enum: STUDY_SESSION_TYPES },
    priority: { type: 'string', enum: STUDY_PRIORITIES },
  },
};

export const AI_PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'changeSummary', 'recommendations', 'topics', 'days'],
  properties: {
    title: str('Plan title, at most 100 characters.'),
    summary: str('Two to four sentences describing the strategy of the plan.'),
    changeSummary: str('For adjustments: what changed and why, in two to four sentences. Empty string for new plans.'),
    recommendations: { type: 'array', items: str('Personalised, specific study recommendation, at most 200 characters.'), description: '3 to 6 recommendations.' },
    topics: {
      type: 'array',
      description: 'One entry for each topic in the provided list, in recommended learning order.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'description', 'difficulty', 'priority'],
        properties: {
          name: str('Topic name exactly as provided.'),
          description: str('One sentence on what this topic covers, at most 200 characters.'),
          difficulty: { type: 'string', enum: STUDY_DIFFICULTIES },
          priority: { type: 'string', enum: STUDY_PRIORITIES },
        },
      },
    },
    days: {
      type: 'array',
      description: 'Study days in chronological order. Only dates from the allowed study date list.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['date', 'goal', 'sessions'],
        properties: {
          date: { type: 'string', format: 'date', description: 'YYYY-MM-DD from the allowed study dates.' },
          goal: str('The goal for this day, at most 160 characters.'),
          sessions: { type: 'array', items: sessionSchema },
        },
      },
    },
  },
};

// Strip control characters (keep tab/newline), collapse runaway whitespace and cap the length.
// The output is stored as plain text and rendered as text by React, never as HTML or code.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g; // eslint-disable-line no-control-regex
export function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS, '').replace(/[ \t]{3,}/g, '  ').trim().slice(0, max);
}
const cleanList = (value, maxItems, maxLength) => (Array.isArray(value) ? value.map((v) => cleanText(v, maxLength)).filter(Boolean).slice(0, maxItems) : []);
const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

/**
 * Normalises AI output and checks every rule the schedule must satisfy.
 * @param {unknown} raw parsed JSON from the provider
 * @param {{ allowedDates: string[], dailyMinutes: number, topicNames: string[], reservedMinutesByDate?: Map<string, number>,
 *   maxSessions?: number }} ctx
 * @returns {{ ok: boolean, errors: string[], plan: object | null }}
 */
export function validateAiPlan(raw, ctx) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.days)) return { ok: false, errors: ['The response must be an object with a "days" array.'], plan: null };
  const allowed = new Set(ctx.allowedDates);
  const topicByKey = new Map(ctx.topicNames.map((name) => [nameKeyOf(name), name]));
  const reserved = ctx.reservedMinutesByDate ?? new Map();
  const tolerance = (minutes) => Math.round(minutes * 1.1) + 5;

  const byDate = new Map();
  for (const day of raw.days) {
    const date = typeof day?.date === 'string' ? day.date.trim() : '';
    if (!parseDateKey(date)) { errors.push(`"${String(day?.date).slice(0, 20)}" is not a valid YYYY-MM-DD date.`); continue; }
    if (!allowed.has(date)) { errors.push(`${date} is not one of the allowed study dates.`); continue; }
    const entry = byDate.get(date) ?? { date, goal: '', sessions: [] };
    entry.goal = entry.goal || cleanText(day.goal, 300);
    for (const s of Array.isArray(day.sessions) ? day.sessions : []) {
      const title = cleanText(s?.title, 200);
      const duration = Number(s?.durationMinutes);
      if (!title) { errors.push(`A session on ${date} has no title.`); continue; }
      if (!Number.isInteger(duration) || duration < STUDY_LIMITS.minSessionMinutes || duration > STUDY_LIMITS.maxSessionMinutes) {
        errors.push(`Session "${title.slice(0, 60)}" on ${date} must last ${STUDY_LIMITS.minSessionMinutes}–${STUDY_LIMITS.maxSessionMinutes} whole minutes.`);
        continue;
      }
      const topic = topicByKey.get(nameKeyOf(typeof s.topic === 'string' ? s.topic : '')) ?? null;
      entry.sessions.push({
        title,
        topic,
        description: cleanText(s.description, 1000),
        objectives: cleanList(s.objectives, 6, 300),
        activities: cleanList(s.activities, 6, 300),
        durationMinutes: duration,
        type: oneOf(s.type, STUDY_SESSION_TYPES, 'learning'),
        priority: oneOf(s.priority, STUDY_PRIORITIES, 'medium'),
      });
    }
    byDate.set(date, entry);
  }

  const days = [...byDate.values()].filter((d) => d.sessions.length).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) {
    const minutes = day.sessions.reduce((sum, s) => sum + s.durationMinutes, 0) + (reserved.get(day.date) ?? 0);
    if (minutes > tolerance(ctx.dailyMinutes)) errors.push(`${day.date} has ${minutes} minutes of study, more than the ${ctx.dailyMinutes}-minute daily limit.`);
  }
  const sessionCount = days.reduce((sum, d) => sum + d.sessions.length, 0);
  if (!sessionCount) errors.push('The plan contains no study sessions.');
  if (sessionCount > (ctx.maxSessions ?? STUDY_LIMITS.maxSessionsPerPlan)) errors.push(`The plan has ${sessionCount} sessions; the maximum is ${ctx.maxSessions ?? STUDY_LIMITS.maxSessionsPerPlan}.`);

  const topics = [];
  for (const t of Array.isArray(raw.topics) ? raw.topics : []) {
    const name = topicByKey.get(nameKeyOf(typeof t?.name === 'string' ? t.name : ''));
    if (name && !topics.some((x) => x.name === name)) topics.push({ name, description: cleanText(t.description, 600), difficulty: oneOf(t.difficulty, STUDY_DIFFICULTIES, 'medium'), priority: oneOf(t.priority, STUDY_PRIORITIES, 'medium') });
  }

  const plan = {
    title: cleanText(raw.title, 160),
    summary: cleanText(raw.summary, 2000),
    changeSummary: cleanText(raw.changeSummary, 2000),
    recommendations: cleanList(raw.recommendations, 8, 400),
    topics,
    days,
  };
  return { ok: errors.length === 0, errors: [...new Set(errors)].slice(0, 15), plan: errors.length ? null : plan };
}
