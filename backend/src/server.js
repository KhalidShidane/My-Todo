import { getConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';
import { startScheduler } from './services/scheduler.service.js';

const config = getConfig();
await connectDatabase(config.MONGODB_URI, { autoIndex: config.NODE_ENV !== 'production' });
const server = createApp().listen(config.PORT, () => logger.info({ port: config.PORT }, 'Taskly API listening'));
const scheduler = startScheduler();
const shutdown = () => { clearInterval(scheduler); server.close(async () => { await disconnectDatabase(); process.exit(0); }); };
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
