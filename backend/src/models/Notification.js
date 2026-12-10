import mongoose from 'mongoose';
import { ownershipGuard } from './plugins.js';

const notificationSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  type: { type: String, enum: ['due_soon', 'overdue', 'reminder', 'task_completed', 'recurrence_created', 'study_session', 'study_overdue', 'exam_soon', 'study_plan_completed', 'system'], required: true },
  title: { type: String, required: true, maxlength: 160 },
  message: { type: String, default: '', maxlength: 500 },
  resourceType: { type: String, enum: ['task', 'project', 'study_plan', 'system', null], default: null },
  resourceId: { type: mongoose.Schema.Types.ObjectId, default: null },
  dedupeKey: { type: String, required: true, maxlength: 200 },
  isRead: { type: Boolean, default: false },
  readAt: { type: Date, default: null },
}, { timestamps: true, collection: 'notifications', strict: true });
notificationSchema.index({ tenantId: 1, createdAt: -1 });
notificationSchema.index({ tenantId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ tenantId: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 15_552_000 });
ownershipGuard(notificationSchema, { field: 'tenantId' });
export const Notification = mongoose.models.Notification ?? mongoose.model('Notification', notificationSchema);
