import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { config } from './env.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PERSISTENT_DB_PATH = path.resolve(__dirname, '../../.mongodb-data');

let memoryServer = null;
let isPersistentEmbedded = false;

function isPortOpen(port, host = '127.0.0.1', timeoutMs = 800) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (open) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

export async function connectDB(uriOverride) {
  let uri = uriOverride || config.mongoUri;

  if (!uri && config.useMemoryDb) {
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');

    if (config.isTest) {
      // Ephemeral in-memory replica set for isolated automated tests
      memoryServer = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger' },
      });
      isPersistentEmbedded = false;
      uri = memoryServer.getUri('suhaimsoft_perfume_test');
    } else {
      const localPort = Number(process.env.LOCAL_MONGO_PORT || 27018);

      // Reuse already-running local persistent MongoDB (e.g. concurrent dev/seed or nodemon restart)
      if (await isPortOpen(localPort)) {
        uri = `mongodb://127.0.0.1:${localPort}/suhaimsoft_perfume?directConnection=true`;
        logger.info(`Connecting to running local persistent MongoDB on port ${localPort}`);
      } else {
        fs.mkdirSync(PERSISTENT_DB_PATH, { recursive: true });
        memoryServer = await MongoMemoryReplSet.create({
          instanceOpts: [
            {
              port: localPort,
              dbPath: PERSISTENT_DB_PATH,
              storageEngine: 'wiredTiger',
            },
          ],
          replSet: {
            count: 1,
            name: 'suhaimsoft_rs',
            storageEngine: 'wiredTiger',
          },
        });
        isPersistentEmbedded = true;
        uri = memoryServer.getUri('suhaimsoft_perfume');
        logger.info(`Local persistent MongoDB started at ${PERSISTENT_DB_PATH}`);
      }
    }
  }

  if (!uri) throw new Error('MONGODB_URI is required');

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { autoIndex: true, serverSelectionTimeoutMS: 15000 });
  logger.info(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop({ doCleanup: !isPersistentEmbedded });
    memoryServer = null;
    isPersistentEmbedded = false;
  }
}

export function isMemoryDb() {
  return !!memoryServer;
}
