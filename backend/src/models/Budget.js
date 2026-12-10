import mongoose from 'mongoose';
import { ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;
const allocationSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
  amount: { type: Number, required: true, min: 0, max: 999_999_999_999 },
});

const budgetSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  income: { type: Number, required: true, min: 0, max: 999_999_999_999, default: 0 },
  currency: { type: String, enum: ['USD', 'SOS', 'KES'], default: 'USD' },
  allocations: { type: [allocationSchema], default: [] },
}, { timestamps: true, collection: 'budgets', strict: true });

budgetSchema.index({ tenantId: 1 }, { unique: true, name: 'tenant_budget_unique' });
ownershipGuard(budgetSchema, { field: 'tenantId' });
toJSONPlugin(budgetSchema);

export const Budget = mongoose.models.Budget ?? mongoose.model('Budget', budgetSchema);
