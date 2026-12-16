import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let memoryServer = null;
let connectionMode = 'uninitialized';
let fallbackNotice = null;

export function getDatabaseInfo() {
  return {
    mode: connectionMode,
    readyState: mongoose.connection.readyState,
    dbName: mongoose.connection.name || 'jansetu',
    ...(fallbackNotice ? { fallbackNotice } : {}),
  };
}

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const configuredUri = (process.env.MONGODB_URI || '').trim();

  if (configuredUri) {
    try {
      await mongoose.connect(configuredUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });
      connectionMode = 'external-mongodb';
      fallbackNotice = null;
      console.log('[JanSetu DB] Connected to MongoDB via MONGODB_URI');
      return mongoose.connection;
    } catch (err) {
      console.warn(
        '[JanSetu DB] Could not reach external MONGODB_URI (check Atlas Network Access IP whitelist, e.g. 0.0.0.0/0 for cloud hosts). Falling back to local embedded MongoDB:',
        err.message
      );
      fallbackNotice =
        'External MONGODB_URI was unreachable (Atlas IP whitelist or network restriction); running on local embedded MongoDB.';
      await mongoose.disconnect().catch(() => {});
    }
  }

  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.resolve(__dirname, '..', 'data', 'mongodb');
  fs.mkdirSync(dbPath, { recursive: true });

  const lockFile = path.join(dbPath, 'mongod.lock');
  if (fs.existsSync(lockFile)) {
    try {
      const content = fs.readFileSync(lockFile, 'utf8').trim();
      if (!content) fs.unlinkSync(lockFile);
    } catch {
      // Ignore lock file read issues
    }
  }

  try {
    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbName: 'jansetu',
        dbPath,
        storageEngine: 'wiredTiger',
      },
    });
    connectionMode = 'embedded-mongodb-wiredtiger';
  } catch (err) {
    console.warn('[JanSetu DB] Persistent WiredTiger start fallback, using ephemeral MongoDB:', err.message);
    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbName: 'jansetu',
      },
    });
    connectionMode = 'embedded-mongodb-memory';
  }

  const uri = memoryServer.getUri('jansetu');
  await mongoose.connect(uri);
  console.log(`[JanSetu DB] Connected to local MongoDB (${connectionMode})`);
  return mongoose.connection;
}

export async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
