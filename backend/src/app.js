import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getConfig } from './config/env.js';
import { requestId, noStore, rejectOperatorKeys, requireJson, verifyOrigin, limiters } from './middleware/security.js';
import { errorHandler, notFoundRoute } from './middleware/errors.js';
import { apiRouter } from './routes/index.js';
import { isDatabaseReady } from './config/db.js';

export function createApp() {
  const config = getConfig();
  const app = express();
  app.disable('x-powered-by');
  if (config.TRUST_PROXY) app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  app.use(cors({ origin: config.CORS_ORIGINS, credentials: true, methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'], allowedHeaders: ['Content-Type', 'X-Request-Id'] }));
  app.use(requestId, express.json({ limit: '8mb', strict: true }), cookieParser(), requireJson, rejectOperatorKeys, verifyOrigin, limiters.global);
  app.get('/health', (_req, res) => res.status(isDatabaseReady() ? 200 : 503).json({ success: true, data: { status: isDatabaseReady() ? 'ok' : 'degraded', database: isDatabaseReady() ? 'connected' : 'disconnected' } }));
  app.use('/api/v1', noStore, apiRouter);
  app.use(notFoundRoute);
  app.use(errorHandler);
  return app;
}
