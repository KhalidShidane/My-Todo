import { mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { getConfig } from '../src/config/env.js';
import { logger } from '../src/utils/logger.js';

const config = getConfig();
const port = 27018;
const dbPath = fileURLToPath(new URL('../.mongo-data/', import.meta.url));
await mkdir(dbPath, { recursive: true });
const mongod = spawn(process.env.MONGOD_PATH || 'mongod', ['--dbpath', dbPath, '--replSet', 'rs0', '--port', String(port), '--bind_ip', '127.0.0.1'], { stdio: 'inherit' });
mongod.once('error', (error) => { logger.error({ message: error.message }, 'Could not start mongod; install MongoDB or set MONGOD_PATH.'); process.exitCode = 1; });

let connected = false;
for (let attempt = 0; attempt < 30 && !connected; attempt += 1) {
  try { await mongoose.connect(`mongodb://127.0.0.1:${port}/admin`, { serverSelectionTimeoutMS: 1000 }); connected = true; }
  catch { await new Promise((resolve) => setTimeout(resolve, 1000)); }
}
if (!connected) { mongod.kill(); throw new Error('MongoDB did not become ready within 30 seconds.'); }
try {
  try { await mongoose.connection.db.admin().command({ replSetGetStatus: 1 }); }
  catch { await mongoose.connection.db.admin().command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${port}` }] } }); }
  logger.info({ uri: config.MONGODB_URI }, 'Local MongoDB replica set is ready. Keep this process running.');
} finally { await mongoose.disconnect(); }

await new Promise((resolve) => mongod.once('exit', resolve));
