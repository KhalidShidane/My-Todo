import mongoose from 'mongoose';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;
const PERIODS = ['weekly', 'monthly', 'yearly', 'long-term'];
const STATUSES = ['active', 'completed'];

const goalSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, default: '', maxlength: 500 },
    period: { type: String, enum: PERIODS, required: true, default: 'weekly' },
    targetDate: { type: String, default: '', match: /^$|^\d{4}-\d{2}-\d{2}$/ },
    status: { type: String, enum: STATUSES, default: 'active' },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'goals', strict: true },
);

goalSchema.pre('validate', function syncCompletion() {
  this.completedAt = this.status === 'completed' ? (this.completedAt ?? new Date()) : null;
});

goalSchema.index({ tenantId: 1, period: 1, status: 1, createdAt: -1 }, { name: 'tenant_period_status_created' });
ownershipGuard(goalSchema, { field: 'tenantId' });
toJSONPlugin(goalSchema);

export const Goal = mongoose.models.Goal ?? mongoose.model('Goal', goalSchema);
