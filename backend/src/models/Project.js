import mongoose from 'mongoose';
import { PROJECT_STATUSES } from '../config/constants.js';
import { nameKeyOf, ownershipGuard } from './plugins.js';

const { Schema } = mongoose;

const projectSchema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    nameKey: { type: String, required: true },
    description: { type: String, default: '', maxlength: 2000 },
    color: { type: String, default: '#0EA5E9', match: /^#[0-9A-F]{6}$/ },
    status: { type: String, enum: PROJECT_STATUSES, default: 'active' },
    startDate: { type: Date, default: null },
    deadline: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    notificationState: { notifiedDeadlineSoonAt: { type: Date, default: null } },
  },
  { timestamps: true, collection: 'projects', strict: true },
);

projectSchema.pre('validate', function syncDerived() {
  if (this.startDate && this.deadline && this.startDate > this.deadline) this.invalidate('deadline', 'Deadline must be on or after the start date.');
  this.nameKey = nameKeyOf(this.name);
  if (this.color) this.color = this.color.toUpperCase();
  if (this.status === 'completed' && !this.completedAt) this.completedAt = new Date();
  if (this.status !== 'completed') this.completedAt = null;
});

projectSchema.index({ owner: 1, nameKey: 1 }, { unique: true, name: 'owner_namekey_unique' });
projectSchema.index({ tenantId: 1, nameKey: 1 }, { unique: true, name: 'tenant_namekey_unique' });
projectSchema.index({ tenantId: 1, status: 1, deadline: 1 }, { name: 'tenant_status_deadline' });
projectSchema.index({ owner: 1, status: 1, deadline: 1 }, { name: 'owner_status_deadline' });
projectSchema.index({ owner: 1, createdAt: -1 }, { name: 'owner_created' });
projectSchema.index({ status: 1, deadline: 1 }, { name: 'sched_status_deadline' });

ownershipGuard(projectSchema, { field: 'tenantId' });

export const Project = mongoose.models.Project ?? mongoose.model('Project', projectSchema);
