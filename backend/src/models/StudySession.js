import mongoose from 'mongoose';
import { STUDY_LIMITS, STUDY_PRIORITIES, STUDY_SESSION_STATUSES, STUDY_SESSION_TYPES } from '../config/constants.js';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;
const textList = (max) => ({ type: [{ type: String, trim: true, maxlength: 300 }], default: [], validate: { validator: (v) => v.length <= max, message: `At most ${max} items` } });

const studySessionSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  plan: { type: Schema.Types.ObjectId, ref: 'StudyPlan', required: true, immutable: true },
  topic: { type: Schema.Types.ObjectId, ref: 'StudyTopic', default: null },
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  description: { type: String, default: '', maxlength: 1000 },
  objectives: textList(8),
  activities: textList(8),
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  order: { type: Number, default: 0, min: 0 },
  durationMinutes: { type: Number, required: true, min: STUDY_LIMITS.minSessionMinutes, max: STUDY_LIMITS.maxSessionMinutes },
  type: { type: String, enum: STUDY_SESSION_TYPES, default: 'learning' },
  priority: { type: String, enum: STUDY_PRIORITIES, default: 'medium' },
  status: { type: String, enum: STUDY_SESSION_STATUSES, default: 'pending' },
  notes: { type: String, default: '', maxlength: 4000 },
  actualMinutes: { type: Number, min: 0, max: 1440, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  // Distinguishes AI output from user changes: origin says who created it, userEdited marks later
  // manual edits, aiOriginal keeps the generated values so the UI can show what changed.
  origin: { type: String, enum: ['ai', 'user'], default: 'ai', immutable: true },
  userEdited: { type: Boolean, default: false },
  aiOriginal: {
    title: { type: String, default: null },
    date: { type: String, default: null },
    durationMinutes: { type: Number, default: null },
  },
  task: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
}, { timestamps: true, collection: 'study_sessions', strict: true });

studySessionSchema.pre('validate', function syncStatusDates() {
  if (this.status === 'completed' && !this.completedAt) this.completedAt = new Date();
  if (this.status !== 'completed') this.completedAt = null;
  if (this.status === 'in_progress' && !this.startedAt) this.startedAt = new Date();
});

studySessionSchema.index({ tenantId: 1, plan: 1, date: 1, order: 1 }, { name: 'tenant_plan_date_order' });
studySessionSchema.index({ tenantId: 1, status: 1, date: 1 }, { name: 'tenant_status_date' });
studySessionSchema.index({ tenantId: 1, completedAt: -1 }, { name: 'tenant_completed' });
studySessionSchema.index({ tenantId: 1, task: 1 }, { name: 'tenant_task', partialFilterExpression: { task: { $type: 'objectId' } } });
studySessionSchema.index({ status: 1, date: 1 }, { name: 'sched_status_date' });

ownershipGuard(studySessionSchema, { field: 'tenantId' });
toJSONPlugin(studySessionSchema);

export const StudySession = mongoose.models.StudySession ?? mongoose.model('StudySession', studySessionSchema);
