import mongoose from 'mongoose';
import {
  KNOWLEDGE_LEVELS, LEARNING_GOALS, PREFERRED_TIMES, STUDY_DIFFICULTIES, STUDY_PLAN_STATUSES, AI_FEATURES,
} from '../config/constants.js';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;
const dateKey = { type: String, match: /^\d{4}-\d{2}-\d{2}$/ };

// The student's planning inputs. Dates are local calendar dates (YYYY-MM-DD) in the user's time zone.
const inputsSchema = new Schema({
  startDate: { ...dateKey, required: true },
  examDate: { ...dateKey, required: true },
  dailyMinutes: { type: Number, min: 15, max: 720, required: true },
  studyDays: { type: [{ type: Number, min: 0, max: 6 }], required: true },
  knowledgeLevel: { type: String, enum: KNOWLEDGE_LEVELS, required: true },
  goal: { type: String, enum: LEARNING_GOALS, required: true },
  customGoal: { type: String, default: '', maxlength: 300 },
  preferredTime: { type: String, enum: [...PREFERRED_TIMES, null], default: null },
  breakMinutes: { type: Number, min: 0, max: 60, default: null },
  courseDifficulty: { type: String, enum: [...STUDY_DIFFICULTIES, null], default: null },
  instructions: { type: String, default: '', maxlength: 1000 },
  completedTopics: { type: [{ type: String, maxlength: 120 }], default: [] },
  difficultTopics: { type: [{ type: String, maxlength: 120 }], default: [] },
}, { _id: false });

const dayGoalSchema = new Schema({
  date: { ...dateKey, required: true },
  goal: { type: String, default: '', maxlength: 300 },
}, { _id: false });

const studyPlanSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 160 },
  courseName: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  status: { type: String, enum: STUDY_PLAN_STATUSES, default: 'draft' },
  inputs: { type: inputsSchema, required: true },
  overview: {
    summary: { type: String, default: '', maxlength: 2000 },
    recommendations: { type: [{ type: String, maxlength: 400 }], default: [] },
  },
  days: { type: [dayGoalSchema], default: [] },
  ai: {
    provider: { type: String, default: null },
    model: { type: String, default: null },
    generatedAt: { type: Date, default: null },
    generationCount: { type: Number, default: 0 },
  },
  // Background AI job state. Only one job may run per plan (claimed atomically).
  generation: {
    state: { type: String, enum: ['idle', 'running', 'failed'], default: 'idle' },
    kind: { type: String, enum: [...AI_FEATURES, null], default: null },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    errorCode: { type: String, default: null },
    errorMessage: { type: String, default: null, maxlength: 300 },
  },
  // AI-proposed adjustment awaiting the user's confirmation. Stored server-side so the client can
  // only accept or discard it, never inject its own "AI" content.
  pendingAdjustment: { type: Schema.Types.Mixed, default: null },
  completedAt: { type: Date, default: null },
  userModifiedAt: { type: Date, default: null },
  notificationState: {
    examSoonFor: { type: String, default: null },
    completedNotifiedAt: { type: Date, default: null },
  },
}, { timestamps: true, collection: 'study_plans', strict: true });

studyPlanSchema.index({ tenantId: 1, status: 1, 'inputs.examDate': 1 }, { name: 'tenant_status_exam' });
studyPlanSchema.index({ tenantId: 1, createdAt: -1 }, { name: 'tenant_created' });
studyPlanSchema.index({ status: 1, 'inputs.examDate': 1 }, { name: 'sched_status_exam' });

ownershipGuard(studyPlanSchema, { field: 'tenantId' });
toJSONPlugin(studyPlanSchema);

export const StudyPlan = mongoose.models.StudyPlan ?? mongoose.model('StudyPlan', studyPlanSchema);
