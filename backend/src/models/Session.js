import mongoose from 'mongoose';
import { SESSION_REVOKE_REASONS } from '../config/constants.js';
import { ownershipGuard } from './plugins.js';

const { Schema } = mongoose;

// One document per signed-in device; holds the SHA-256 hash of the current refresh token
// (docs/DATABASE-DESIGN.md §4.6, SECURITY-ARCHITECTURE.md §6).
const sessionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    tokenHash: { type: String, required: true },
    previousTokenHash: { type: String, default: null },
    rotatedAt: { type: Date, default: null },
    rememberMe: { type: Boolean, default: false },
    userAgent: { type: String, default: '', maxlength: 512 },
    ip: { type: String, default: '' },
    lastUsedAt: { type: Date, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, enum: [...SESSION_REVOKE_REASONS, null], default: null },
  },
  { timestamps: true, collection: 'sessions', strict: true },
);

sessionSchema.index({ tokenHash: 1 }, { unique: true, name: 'token_hash_unique' });
sessionSchema.index({ previousTokenHash: 1 }, { name: 'previous_token_hash', partialFilterExpression: { previousTokenHash: { $type: 'string' } } });
sessionSchema.index({ user: 1, revokedAt: 1, expiresAt: -1 }, { name: 'user_active' });
sessionSchema.index({ expiresAt: 1 }, { name: 'ttl_expires', expireAfterSeconds: 0 });

ownershipGuard(sessionSchema, { field: 'user' });

export const Session = mongoose.models.Session ?? mongoose.model('Session', sessionSchema);
