import mongoose from 'mongoose';
import { ownershipGuard } from './plugins.js';

const taskActivitySchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  task: { type: mongoose.Schema.Types.ObjectId, ref: 'Task', required: true },
  action: { type: String, enum: ['created', 'updated', 'status_changed', 'priority_changed', 'due_date_changed', 'completed', 'reopened', 'deleted', 'recurrence_created'], required: true },
  changes: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'task_activities', strict: true });
taskActivitySchema.index({ tenantId: 1, task: 1, createdAt: -1 });
ownershipGuard(taskActivitySchema, { field: 'tenantId' });
export const TaskActivity = mongoose.models.TaskActivity ?? mongoose.model('TaskActivity', taskActivitySchema);
