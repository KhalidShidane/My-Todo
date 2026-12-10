import mongoose from 'mongoose';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;

const tenantSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  slug: { type: String, required: true, lowercase: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  plan: { type: String, enum: ['free'], default: 'free' },
  preferences: {
    defaultTaskView: { type: String, enum: ['all', 'open', 'today', 'overdue', 'upcoming', 'completed'], default: 'all' },
  },
}, { timestamps: true, collection: 'tenants', strict: true });

tenantSchema.index({ owner: 1 }, { unique: true, name: 'tenant_owner_unique' });
tenantSchema.index({ slug: 1 }, { unique: true, name: 'tenant_slug_unique' });
tenantSchema.index({ status: 1, createdAt: -1 }, { name: 'tenant_status_created' });

ownershipGuard(tenantSchema, { field: 'owner' });
toJSONPlugin(tenantSchema);

export const Tenant = mongoose.models.Tenant ?? mongoose.model('Tenant', tenantSchema);
