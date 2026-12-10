import mongoose from 'mongoose';
import { AUDIT_ACTIONS } from '../config/constants.js';

const { Schema } = mongoose;

// Append-only security/admin event log, 180-day retention (docs/DATABASE-DESIGN.md §4.7).
const auditLogSchema = new Schema(
  {
    actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    targetUser: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', default: null },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    ip: { type: String, default: '' },
    userAgent: { type: String, default: '', maxlength: 512 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'audit_logs', strict: true },
);

auditLogSchema.index({ createdAt: 1 }, { name: 'ttl_created', expireAfterSeconds: 15_552_000 });
auditLogSchema.index({ action: 1, createdAt: -1 }, { name: 'action_created' });
auditLogSchema.index({ actor: 1, createdAt: -1 }, { name: 'actor_created' });
auditLogSchema.index({ targetUser: 1, createdAt: -1 }, { name: 'target_created' });

export const AuditLog = mongoose.models.AuditLog ?? mongoose.model('AuditLog', auditLogSchema);
