import mongoose from 'mongoose';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const savedViewSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
  filters: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true, collection: 'saved_views', strict: true });
savedViewSchema.index({ tenantId: 1, name: 1 }, { unique: true });
ownershipGuard(savedViewSchema, { field: 'tenantId' });
toJSONPlugin(savedViewSchema);
export const SavedView = mongoose.models.SavedView ?? mongoose.model('SavedView', savedViewSchema);
