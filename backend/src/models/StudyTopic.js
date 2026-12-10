import mongoose from 'mongoose';
import { STUDY_DIFFICULTIES, STUDY_PRIORITIES } from '../config/constants.js';
import { nameKeyOf, ownershipGuard, toJSONPlugin } from './plugins.js';

const { Schema } = mongoose;

// Topic progress (status, minutes, percentage) is derived from its sessions on read, so it can never
// drift from the stored session state. Only an explicit manual completion is stored here.
const studyTopicSchema = new Schema({
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  tenantId: { type: Schema.Types.ObjectId, ref: 'Tenant', required: true, immutable: true },
  plan: { type: Schema.Types.ObjectId, ref: 'StudyPlan', required: true, immutable: true },
  name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
  nameKey: { type: String, required: true },
  description: { type: String, default: '', maxlength: 600 },
  difficulty: { type: String, enum: STUDY_DIFFICULTIES, default: 'medium' },
  priority: { type: String, enum: STUDY_PRIORITIES, default: 'medium' },
  order: { type: Number, default: 0, min: 0 },
  alreadyKnown: { type: Boolean, default: false },
  manuallyCompleted: { type: Boolean, default: false },
  completedAt: { type: Date, default: null },
}, { timestamps: true, collection: 'study_topics', strict: true });

studyTopicSchema.pre('validate', function syncKey() {
  this.nameKey = nameKeyOf(this.name);
});

studyTopicSchema.index({ tenantId: 1, plan: 1, nameKey: 1 }, { unique: true, name: 'tenant_plan_topic_unique' });
studyTopicSchema.index({ tenantId: 1, plan: 1, order: 1 }, { name: 'tenant_plan_order' });

ownershipGuard(studyTopicSchema, { field: 'tenantId' });
toJSONPlugin(studyTopicSchema, { hide: ['nameKey'] });

export const StudyTopic = mongoose.models.StudyTopic ?? mongoose.model('StudyTopic', studyTopicSchema);
