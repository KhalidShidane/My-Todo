import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { User, Task, Project, Goal, Budget, Session, AuditLog, TaskActivity, SavedView, Notification, PlatformSetting, StudyPlan, StudyTopic, StudySession, AiUsage } from '../src/services/models.repository.js';

const config = getConfig();
await connectDatabase(config.MONGODB_URI, { autoIndex: false });

try {
  for (const model of [User, Task, Project, Goal, Budget, Session, AuditLog, TaskActivity, SavedView, Notification, PlatformSetting, StudyPlan, StudyTopic, StudySession, AiUsage]) {
    await model.createIndexes();
    console.info(`Indexes ready: ${model.collection.name}`);
  }
} finally {
  await disconnectDatabase();
}
