import mongoose from 'mongoose';
import { supportsTransactions } from '../config/db.js';

/**
 * Runs fn(session) inside a MongoDB transaction (all-or-nothing, NFR-REL-03).
 * On a standalone mongod (no transaction support) fn runs with session = undefined.
 * @template T
 * @param {(session: import('mongoose').ClientSession|undefined) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withTransaction(fn) {
  if (!(await supportsTransactions())) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
