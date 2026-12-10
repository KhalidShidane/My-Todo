import mongoose from 'mongoose';

const platformSettingSchema = new mongoose.Schema({
  _id: { type: String, default: 'platform' },
  registrationEnabled: { type: Boolean, default: true },
  maintenance: { enabled: { type: Boolean, default: false }, message: { type: String, default: '', maxlength: 300 } },
  announcement: { enabled: { type: Boolean, default: false }, message: { type: String, default: '', maxlength: 300 }, variant: { type: String, enum: ['info','warning','success'], default: 'info' } },
  limits: { maxTasksPerUser: { type: Number, default: 10000 }, maxProjectsPerUser: { type: Number, default: 200 } },
  // AI usage controls. Provider credentials stay in server environment variables, never here.
  ai: { enabled: { type: Boolean, default: true }, dailyRequestsPerUser: { type: Number, min: 1, max: 1000, default: 30 } },
}, { timestamps: true, collection: 'platform_settings', strict: true, _id: false });
export const PlatformSetting = mongoose.models.PlatformSetting ?? mongoose.model('PlatformSetting', platformSettingSchema);
