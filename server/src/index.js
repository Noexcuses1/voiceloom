import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import env from './config/env.js';
import logger from './utils/logger.js';
import CallSession from './models/CallSession.js';
import Conversation from './models/Conversation.js';
import Character from './models/Character.js';
import Group from './models/Group.js';
import { findStaleUniqueIndexes } from './services/authDiagnostics.js';
import mongoose from 'mongoose';

const app = createApp();

let server;

// Mark call sessions that were left "in-progress" by a crash/restart as aborted,
// so they never linger in a half-open state.
async function recoverStaleSessions() {
  try {
    const cutoff = new Date(Date.now() - 60 * 60 * 1000);
    const stale = await CallSession.find({ status: 'in-progress', startedAt: { $lt: cutoff } }).lean();
    if (!stale.length) return;

    const ids = stale.map((s) => s._id);
    const conversations = stale.map((s) => s.conversation).filter(Boolean);

    await CallSession.updateMany({ _id: { $in: ids } }, { status: 'aborted', endedAt: new Date() });
    await Conversation.updateMany(
      { _id: { $in: conversations }, status: 'active' },
      { status: 'ended', endedAt: new Date() }
    );
    logger.warn(`Recovered ${ids.length} stale call session(s)`);
  } catch (err) {
    logger.warn('Failed to recover stale sessions', { error: err.message });
  }
}

// One-time, idempotent migration: migrate legacy "AI Family" characters
// (inFamily flag) into a real "My Family" group. Characters keep their
// identity and are only referenced by the new group.
async function migrateLegacyFamilyGroups() {
  try {
    const legacy = await Character.find({ inFamily: true }).lean();
    if (!legacy.length) return;

    const byOwner = new Map();
    for (const c of legacy) {
      const key = c.owner.toString();
      if (!byOwner.has(key)) byOwner.set(key, []);
      byOwner.get(key).push(c._id.toString());
    }

    for (const [ownerId, memberIds] of byOwner.entries()) {
      const existing = await Group.findOne({ owner: ownerId, name: 'My Family' });
      if (existing) continue;

      await Group.create({
        owner: ownerId,
        name: 'My Family',
        description: 'Migrated from your previous AI Family.',
        members: memberIds,
      });
      logger.info(`Migrated ${memberIds.length} legacy family character(s) into "My Family" group`);
    }
  } catch (err) {
    logger.warn('Legacy family group migration failed', { error: err.message });
  }
}

// Detect a stale/incorrect unique index on the `users` collection (the classic
// cause of "every username is already taken"). Non-fatal: logs a loud error and
// points the operator at the diagnostic script.
async function checkUserIndexes() {
  try {
    const indexes = await mongoose.connection.db.collection('users').indexes();
    const stale = findStaleUniqueIndexes(indexes);
    if (stale.length) {
      logger.error('STALE UNIQUE INDEX DETECTED on users collection — registration will fail with 409', {
        indexes: stale.map((i) => ({ name: i.name, key: i.key })),
        hint: 'Run `node scripts/diag-auth.js --fix` on the server to drop it.',
      });
    }
  } catch (err) {
    logger.warn('Failed to inspect user indexes', { error: err.message });
  }
}

async function start() {
  if (env.isProd && env.jwtSecret === 'dev-insecure-secret-change-me') {
    logger.warn('WARNING: using the default JWT_SECRET. Set a strong JWT_SECRET in production.');
  }

  try {
    await connectDatabase();
    await recoverStaleSessions();
    await migrateLegacyFamilyGroups();
    await checkUserIndexes();
  } catch (err) {
    logger.error('Failed to connect to MongoDB', err);
    process.exit(1);
  }

  // Bind to all interfaces so the container host can route traffic to the app.
  server = app.listen(env.port, '0.0.0.0', () => {
    logger.info(`Server listening on 0.0.0.0:${env.port} (${env.nodeEnv})`);
  });
}

async function shutdown(signal) {
  logger.info(`${signal} received, shutting down gracefully…`);
  if (server) {
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    process.exit(0);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error('Unhandled rejection', err));
process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', err);
  process.exit(1);
});

start();
