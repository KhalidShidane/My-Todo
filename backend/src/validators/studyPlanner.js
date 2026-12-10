import { z } from 'zod';
import {
  KNOWLEDGE_LEVELS, LEARNING_GOALS, PREFERRED_TIMES, STUDY_DIFFICULTIES, STUDY_LIMITS, STUDY_PLAN_STATUSES,
  STUDY_PRIORITIES, STUDY_SESSION_STATUSES, STUDY_SESSION_TYPES,
} from '../config/constants.js';
import { localDate, nonEmpty, objectId, pagination } from './common.js';
import { nameKeyOf } from '../models/plugins.js';

// Route schemas for /study-plans. Every object is strict: unknown keys (including owner/tenant
// fields) are rejected with 400 before a controller runs.

const name = z.string().trim().min(1, 'Enter a topic name.').max(120, 'Use at most 120 characters.');
const nameListRaw = z.array(name).max(STUDY_LIMITS.maxTopics);
const nameList = nameListRaw.default([]);
const topicInput = z.object({ name, description: z.string().trim().max(600).optional().default('') }).strict();
const studyDays = z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one study day.').max(7).transform((days) => [...new Set(days)].sort((a, b) => a - b));
const text = (max) => z.string().trim().max(max);
const textList = (maxItems) => z.array(z.string().trim().min(1).max(300)).max(maxItems);
const duration = z.number().int().min(STUDY_LIMITS.minSessionMinutes, `Use at least ${STUDY_LIMITS.minSessionMinutes} minutes.`).max(STUDY_LIMITS.maxSessionMinutes, `Use at most ${STUDY_LIMITS.maxSessionMinutes} minutes.`);

const planFields = {
  courseName: z.string().trim().min(2, 'Use at least 2 characters.').max(120, 'Use at most 120 characters.'),
  title: z.string().trim().min(1).max(160).optional(),
  examDate: localDate,
  startDate: localDate.optional(),
  dailyMinutes: z.number().int().min(15, 'Plan at least 15 minutes a day.').max(720, 'Plan at most 12 hours a day.'),
  studyDays,
  knowledgeLevel: z.enum(KNOWLEDGE_LEVELS),
  goal: z.enum(LEARNING_GOALS),
  customGoal: text(300).optional().default(''),
  preferredTime: z.enum(PREFERRED_TIMES).nullable().optional(),
  breakMinutes: z.number().int().min(0).max(60).nullable().optional(),
  courseDifficulty: z.enum(STUDY_DIFFICULTIES).nullable().optional(),
  instructions: text(1000).optional().default(''),
  completedTopics: nameList,
  difficultTopics: nameList,
};

function checkPlan(body, ctx) {
  if (body.goal === 'custom' && !body.customGoal?.trim()) ctx.addIssue({ code: 'custom', path: ['customGoal'], message: 'Describe your custom goal.' });
  if (body.startDate && body.examDate && body.examDate <= body.startDate) ctx.addIssue({ code: 'custom', path: ['examDate'], message: 'The exam date must be after the start date.' });
  if (body.topics) {
    const keys = body.topics.map((t) => nameKeyOf(t.name));
    if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', path: ['topics'], message: 'Each topic can only be listed once.' });
    const known = new Set(keys);
    for (const field of ['completedTopics', 'difficultTopics']) {
      if ((body[field] ?? []).some((n) => !known.has(nameKeyOf(n)))) ctx.addIssue({ code: 'custom', path: [field], message: 'Only choose topics from your topic list.' });
    }
  }
}

const planParam = z.object({ planId: objectId }).strict();
const sessionParam = z.object({ planId: objectId, sessionId: objectId }).strict();
const topicParam = z.object({ planId: objectId, topicId: objectId }).strict();

const sessionFields = {
  title: z.string().trim().min(1).max(200),
  topicId: objectId.nullable(),
  description: text(1000),
  objectives: textList(6),
  activities: textList(6),
  date: localDate,
  durationMinutes: duration,
  type: z.enum(STUDY_SESSION_TYPES),
  priority: z.enum(STUDY_PRIORITIES),
  notes: text(4000),
  actualMinutes: z.number().int().min(0).max(1440).nullable(),
};

export const studyPlanSchemas = {
  list: { query: z.object({ ...pagination, status: z.enum(STUDY_PLAN_STATUSES).optional() }).strict() },
  byId: { params: planParam },
  create: {
    body: z.object({ ...planFields, topics: z.array(topicInput).min(1, 'Add at least one topic.').max(STUDY_LIMITS.maxTopics, `Add at most ${STUDY_LIMITS.maxTopics} topics.`) }).strict().superRefine(checkPlan),
  },
  update: {
    params: planParam,
    body: nonEmpty(z.object({
      ...Object.fromEntries(Object.entries(planFields).map(([k, v]) => [k, v.optional()])),
      completedTopics: nameListRaw.optional(),
      difficultTopics: nameListRaw.optional(),
      customGoal: text(300).optional(),
      instructions: text(1000).optional(),
      status: z.enum(['active', 'archived']).optional(),
      summary: text(2000).optional(),
      dayGoals: z.array(z.object({ date: localDate, goal: text(300) }).strict()).max(STUDY_LIMITS.maxPlanDays + 1).optional(),
    }).strict()).superRefine(checkPlan),
  },
  remove: { params: planParam, query: z.object({ taskStrategy: z.enum(['keep', 'delete']).default('keep') }).strict() },
  regenerate: { params: planParam, body: z.object({ preserveEdits: z.boolean().default(true) }).strict() },
  adjust: {
    params: planParam,
    body: z.object({
      request: z.string().trim().min(3, 'Describe what changed.').max(1000, 'Use at most 1000 characters.'),
      examDate: localDate.optional(),
      dailyMinutes: planFields.dailyMinutes.optional(),
      studyDays: studyDays.optional(),
      preserveEdits: z.boolean().default(true),
    }).strict(),
  },
  applyAdjustment: { params: planParam, body: z.object({ proposalId: z.string().uuid() }).strict() },
  createTopic: { params: planParam, body: z.object({ name, description: text(600).optional(), difficulty: z.enum(STUDY_DIFFICULTIES).optional(), priority: z.enum(STUDY_PRIORITIES).optional() }).strict() },
  updateTopic: {
    params: topicParam,
    body: nonEmpty(z.object({ name: name.optional(), description: text(600).optional(), difficulty: z.enum(STUDY_DIFFICULTIES).optional(), priority: z.enum(STUDY_PRIORITIES).optional(), completed: z.boolean().optional(), order: z.number().int().min(0).max(1000).optional() }).strict()),
  },
  topicById: { params: topicParam },
  createSession: {
    params: planParam,
    body: z.object({ ...sessionFields, topicId: sessionFields.topicId.optional(), description: sessionFields.description.optional(), objectives: sessionFields.objectives.optional(), activities: sessionFields.activities.optional(), type: sessionFields.type.default('learning'), priority: sessionFields.priority.default('medium'), notes: sessionFields.notes.optional(), actualMinutes: sessionFields.actualMinutes.optional() }).strict(),
  },
  updateSession: { params: sessionParam, body: nonEmpty(z.object(Object.fromEntries(Object.entries(sessionFields).map(([k, v]) => [k, v.optional()]))).strict()) },
  sessionStatus: { params: sessionParam, body: z.object({ status: z.enum(STUDY_SESSION_STATUSES), actualMinutes: sessionFields.actualMinutes.optional() }).strict() },
  reschedule: { params: sessionParam, body: z.object({ date: localDate }).strict() },
  sessionById: { params: sessionParam },
  reorder: { params: planParam, body: z.object({ date: localDate, sessionIds: z.array(objectId).min(1).max(50) }).strict() },
  addTasks: { params: planParam, body: z.object({ sessionIds: z.array(objectId).min(1).max(STUDY_LIMITS.maxSessionsPerPlan).optional() }).strict() },
};
