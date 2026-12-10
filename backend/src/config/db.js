import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

mongoose.set('strictQuery', true);

/**
 * Connects with exponential backoff (NFR-REL-07): 5 attempts, max 30 s between attempts.
 * @param {string} uri
 */
export async function connectDatabase(uri, { attempts = 5, autoIndex = true } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await mongoose.connect(uri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10_000, autoIndex });
      const { host, port, name } = mongoose.connection;
      logger.info({ host, port, db: name }, 'MongoDB connected');
      return mongoose.connection;
    } catch (err) {
      const wait = Math.min(30_000, 1000 * 2 ** attempt);
      logger.error({ err: err.message, attempt }, 'MongoDB connection failed');
      if (attempt === attempts) throw err;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return undefined;
}

export const disconnectDatabase = () => mongoose.disconnect();

export const isDatabaseReady = () => mongoose.connection.readyState === 1;

let transactionSupport;
/**
 * True when the deployment supports multi-document transactions (replica set / sharded / Atlas).
 * A plain standalone mongod does not.
 */
export async function supportsTransactions() {
  if (transactionSupport !== undefined) return transactionSupport;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    transactionSupport = Boolean(hello.setName || hello.msg === 'isdbgrid');
  } catch {
    transactionSupport = false;
  }
  if (!transactionSupport) logger.warn('MongoDB is standalone: multi-document operations run without transactions. Use a replica set (npm run db:dev) or Atlas.');
  return transactionSupport;
}
