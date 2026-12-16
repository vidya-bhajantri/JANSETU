import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let memoryServer = null;
let connectionMode = 'uninitialized';

export function getDatabaseInfo() {
  return {
    mode: connectionMode,
    readyState: mongoose.connection.readyState,
    dbName: mongoose.connection.name || 'jansetu',
  };
}

export async function connectDB() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  const configuredUri = (process.env.MONGODB_URI || '').trim();

  if (configuredUri) {
    await mongoose.connect(configuredUri, {
      serverSelectionTimeoutMS: 8000,
    });
    connectionMode = 'external-mongodb';
    console.log('[JanSetu DB] Connected to MongoDB via MONGODB_URI');
    return mongoose.connection;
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
