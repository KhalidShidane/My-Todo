import mongoose from 'mongoose';
import { PRIORITIES, PRIORITY_RANK, TASK_STATUSES, LIMITS } from '../config/constants.js';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;

const subtaskSchema = new Schema({
  title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
  isCompleted: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
  position: { type: Number, required: true, min: 0 },
});

const taskSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    notes: { type: String, default: '', maxlength: 10000 },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    priority: { type: String, enum: PRIORITIES, default: 'medium' },
    priorityRank: { type: Number, min: 1, max: 4, default: 2 },
    startDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    allDay: { type: Boolean, default: false },
    reminderAt: { type: Date, default: null },
    recurrence: {
      frequency: { type: String, enum: ['daily', 'weekly', 'monthly', 'yearly', 'custom'], default: null },
      interval: { type: Number, min: 1, max: 365, default: 1 },
      until: { type: Date, default: null },
      nextAt: { type: Date, default: null },
      weekdays: { type: [{ type: Number, min: 0, max: 6 }], default: [] },
      dayOfMonth: { type: Number, min: 1, max: 31, default: null },
    },
    recurrenceKey: { type: String, default: null, select: false },
    dependencies: { type: [{ type: Schema.Types.ObjectId, ref: 'Task' }], default: [] },
    checklist: { type: [{ title: { type: String, trim: true, maxlength: 200 }, isCompleted: { type: Boolean, default: false } }], default: [] },
    completedAt: { type: Date, default: null },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 30, match: /^[a-z0-9][a-z0-9 _-]*$/ }],
      default: [],
      validate: { validator: (v) => v.length <= LIMITS.tagsPerTask, message: `At most ${LIMITS.tagsPerTask} tags` },
    },
    subtasks: {
      type: [subtaskSchema],
      default: [],
      validate: { validator: (v) => v.length <= LIMITS.subtasksPerTask, message: `At most ${LIMITS.subtasksPerTask} subtasks` },
    },
    // Link to an AI Study Planner session (set only by the study planner, never by task APIs).
    studyLink: {
      plan: { type: Schema.Types.ObjectId, ref: 'StudyPlan', default: null },
      session: { type: Schema.Types.ObjectId, ref: 'StudySession', default: null },
      topic: { type: Schema.Types.ObjectId, ref: 'StudyTopic', default: null },
    },
    notificationState: {
      notifiedDueSoonAt: { type: Date, default: null },
      notifiedOverdueAt: { type: Date, default: null },
      notifiedReminderAt: { type: Date, default: null },
    },
  },
  { timestamps: true, collection: 'tasks', strict: true },
);

// Derived fields and invariants kept on every save (BR-06): priorityRank, completedAt ⇔ completed, allDay needs a dueDate.
taskSchema.pre('validate', function syncDerived() {
  if (this.startDate && this.dueDate && this.startDate > this.dueDate) this.invalidate('dueDate', 'Due date must be on or after the start date.');
  this.priorityRank = PRIORITY_RANK[this.priority] ?? 2;
  if (this.status === 'completed' && !this.completedAt) this.completedAt = new Date();
  if (this.status !== 'completed') this.completedAt = null;
  if (!this.dueDate) this.allDay = false;
});

taskSchema.index({ owner: 1, status: 1, dueDate: 1 }, { name: 'owner_status_due' });
taskSchema.index({ tenantId: 1, status: 1, dueDate: 1 }, { name: 'tenant_status_due' });
taskSchema.index({ tenantId: 1, completedAt: -1 }, { name: 'tenant_completed' });
taskSchema.index({ tenantId: 1, project: 1, status: 1 }, { name: 'tenant_project_status' });
taskSchema.index({ tenantId: 1, priorityRank: -1, dueDate: 1 }, { name: 'tenant_priority_due' });
taskSchema.index({ tenantId: 1, tags: 1 }, { name: 'tenant_tags' });
taskSchema.index({ tenantId: 1, startDate: 1 }, { name: 'tenant_start', partialFilterExpression: { startDate: { $type: 'date' } } });
taskSchema.index({ tenantId: 1, reminderAt: 1 }, { name: 'tenant_reminder', partialFilterExpression: { reminderAt: { $type: 'date' } } });
taskSchema.index({ tenantId: 1, 'recurrence.nextAt': 1 }, { name: 'tenant_recurrence', partialFilterExpression: { 'recurrence.nextAt': { $type: 'date' } } });
taskSchema.index({ owner: 1, createdAt: -1 }, { name: 'owner_created' });
taskSchema.index({ tenantId: 1, createdAt: -1 }, { name: 'tenant_created' });
taskSchema.index({ owner: 1, completedAt: -1 }, { name: 'owner_completed' });
taskSchema.index({ owner: 1, project: 1, status: 1 }, { name: 'owner_project_status' });
taskSchema.index({ owner: 1, priorityRank: -1, dueDate: 1 }, { name: 'owner_priority_due' });
taskSchema.index({ owner: 1, tags: 1 }, { name: 'owner_tags' });
taskSchema.index({ owner: 1, startDate: 1 }, { name: 'owner_start', partialFilterExpression: { startDate: { $type: 'date' } } });
taskSchema.index({ status: 1, dueDate: 1 }, { name: 'sched_status_due' });
taskSchema.index({ reminderAt: 1 }, { name: 'sched_reminder', partialFilterExpression: { reminderAt: { $type: 'date' } } });
taskSchema.index({ 'recurrence.nextAt': 1 }, { name: 'sched_recurrence', partialFilterExpression: { 'recurrence.nextAt': { $type: 'date' } } });
// One task per study session: the database enforces duplicate prevention even under concurrent clicks.
taskSchema.index({ tenantId: 1, 'studyLink.session': 1 }, { name: 'tenant_study_session_unique', unique: true, partialFilterExpression: { 'studyLink.session': { $type: 'objectId' } } });
taskSchema.index({ tenantId: 1, 'studyLink.plan': 1 }, { name: 'tenant_study_plan', partialFilterExpression: { 'studyLink.plan': { $type: 'objectId' } } });
taskSchema.index({ recurrenceKey: 1 },{ name: 'recurrence_key_unique', unique: true, partialFilterExpression: { recurrenceKey: { $type: 'string' } } });

ownershipGuard(taskSchema, { field: 'tenantId' });
toJSONPlugin(taskSchema);

export const Task = mongoose.models.Task ?? mongoose.model('Task', taskSchema);
