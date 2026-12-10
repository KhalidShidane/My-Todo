import mongoose from 'mongoose';
import { AI_FEATURES } from '../config/constants.js';
import { ownershipGuard } from './plugins.js';

// Operational AI request log. It deliberately stores no prompt or response content, only metadata
// the Super Admin needs for usage, quota and error monitoring.
const aiUsageSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  feature: { type: String, enum: AI_FEATURES, required: true },
  provider: { type: String, required: true, maxlength: 40 },
  model: { type: String, default: null, maxlength: 100 },
  status: { type: String, enum: ['success', 'error'], required: true },
  errorCode: { type: String, default: null, maxlength: 60 },
  attempts: { type: Number, default: 1, min: 0 },
  inputTokens: { type: Number, default: 0, min: 0 },
  outputTokens: { type: Number, default: 0, min: 0 },
  latencyMs: { type: Number, default: 0, min: 0 },
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'ai_usage', strict: true });

aiUsageSchema.index({ tenantId: 1, createdAt: -1 }, { name: 'tenant_created' });
aiUsageSchema.index({ createdAt: -1, status: 1 }, { name: 'created_status' });
aiUsageSchema.index({ createdAt: 1 }, { name: 'ttl_400_days', expireAfterSeconds: 400 * 86_400 });

ownershipGuard(aiUsageSchema, { field: 'tenantId' });

export const AiUsage = mongoose.models.AiUsage ?? mongoose.model('AiUsage', aiUsageSchema);
