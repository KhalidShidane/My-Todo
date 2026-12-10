import { OwnershipGuardError } from '../utils/ApiError.js';

const QUERY_OPS = [
  'find', 'findOne', 'findOneAndUpdate', 'findOneAndDelete', 'findOneAndReplace',
  'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'countDocuments', 'distinct', 'replaceOne',
];

/**
 * Ownership guard (docs/DATABASE-DESIGN.md §5.2): every query on an owned model must filter by the
 * owner field, unless an explicit, greppable bypass is given: `.setOptions({ ownershipGuard: 'bypass:<reason>' })`.
 * Aggregations must start with a $match on the owner field.
 * @param {import('mongoose').Schema} schema
 * @param {{ field?: string }} options
 */
export function ownershipGuard(schema, { field = 'owner' } = {}) {
  schema.pre(QUERY_OPS, async function guardQuery() {
    const bypass = this.getOptions().ownershipGuard;
    if (typeof bypass === 'string' && bypass.startsWith('bypass:')) return;
    const filter = this.getFilter() ?? {};
    if (filter[field] === undefined || filter[field] === null) {
      throw new OwnershipGuardError(this.model.modelName, this.op);
    }
  });

  schema.pre('aggregate', async function guardAggregate() {
    const bypass = this.options?.ownershipGuard;
    if (typeof bypass === 'string' && bypass.startsWith('bypass:')) return;
    const first = this.pipeline()[0];
    if (!first?.$match || first.$match[field] === undefined) {
      throw new OwnershipGuardError(this._model?.modelName ?? 'aggregate', 'aggregate');
    }
  });
}

/** _id → id, removes __v. Hidden fields are removed by each model's own transform. */
export function toJSONPlugin(schema, { hide = [] } = {}) {
  schema.set('toJSON', {
    virtuals: false,
    versionKey: false,
    transform(_doc, ret) {
      ret.id = String(ret._id);
      delete ret._id;
      delete ret.owner;
      delete ret.tenantId;
      for (const key of hide) delete ret[key];
      return ret;
    },
  });
}

/** Lowercased, whitespace-collapsed key for case-insensitive per-owner uniqueness. */
export const nameKeyOf = (name = '') => name.trim().replace(/\s+/g, ' ').toLowerCase();
