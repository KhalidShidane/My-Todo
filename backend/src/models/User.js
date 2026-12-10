import mongoose from 'mongoose';
import { ACCENT_COLORS, DATE_FORMATS, LEAD_HOURS, PRIORITIES, ROLES, THEMES, TIME_FORMATS, USER_STATUSES } from '../config/constants.js';
import { isValidTimeZone } from '../utils/dates.js';
import { toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;

const settingsSchema = new Schema(
  {
    theme: { type: String, enum: THEMES, default: 'system' },
    accentColor: { type: String, enum: ACCENT_COLORS, default: 'purple' },
    weekStartsOn: { type: Number, enum: [0, 1], default: 1 },
    timeFormat: { type: String, enum: TIME_FORMATS, default: '24h' },
    dateFormat: { type: String, enum: DATE_FORMATS, default: 'medium' },
    defaultPriority: { type: String, enum: PRIORITIES, default: 'medium' },
    defaultTaskView: { type: String, enum: ['all', 'open', 'today', 'overdue', 'upcoming', 'completed'], default: 'all' },
    notifications: {
      enabled: { type: Boolean, default: true },
      dueSoon: { type: Boolean, default: true },
      overdue: { type: Boolean, default: true },
      reminders: { type: Boolean, default: true },
      projectDeadlines: { type: Boolean, default: true },
      dueSoonLeadHours: { type: Number, enum: LEAD_HOURS, default: 24 },
    },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, default: 'user' },
    tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    status: { type: String, enum: USER_STATUSES, default: 'active' },
    avatar: {
      type: new Schema({ url: { type: String, maxlength: 7_000_000 }, storageKey: { type: String, maxlength: 256 } }, { _id: false }),
      default: null,
    },
    bio: { type: String, default: '', maxlength: 280 },
    jobTitle: { type: String, default: '', maxlength: 100 },
    timezone: { type: String, default: 'UTC', validate: { validator: isValidTimeZone, message: 'Invalid time zone' } },
    settings: { type: settingsSchema, default: () => ({}) },
    tokenVersion: { type: Number, default: 0, min: 0 },
    failedLoginAttempts: { type: Number, default: 0, min: 0 },
    lockUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    lastActiveAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: () => new Date() },
    passwordResetTokenHash: { type: String, default: null, select: false },
    passwordResetExpiresAt: { type: Date, default: null, select: false },
    suspension: {
      type: new Schema(
        { reason: { type: String, minlength: 10, maxlength: 500 }, suspendedAt: Date, suspendedBy: { type: Schema.Types.ObjectId, ref: 'User' } },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, collection: 'users', strict: true },
);

userSchema.index({ email: 1 }, { unique: true, name: 'email_unique' });
userSchema.index({ role: 1, status: 1 }, { name: 'role_status' });
userSchema.index({ role: 1 }, { unique: true, name: 'single_super_admin', partialFilterExpression: { role: 'super_admin' } });
userSchema.index({ createdAt: -1 }, { name: 'created_desc' });
userSchema.index({ lastActiveAt: -1 }, { name: 'last_active_desc' });
userSchema.index(
  { passwordResetTokenHash: 1 },
  { name: 'reset_token', partialFilterExpression: { passwordResetTokenHash: { $type: 'string' } } },
);

toJSONPlugin(userSchema, {
  hide: ['passwordHash', 'passwordResetTokenHash', 'passwordResetExpiresAt', 'tokenVersion', 'failedLoginAttempts', 'lockUntil'],
});

export const User = mongoose.models.User ?? mongoose.model('User', userSchema);
