#!/usr/bin/env node
/**
 * Safe authentication diagnostics for the production database.
 *
 * Usage:
 *   node scripts/diag-auth.js          # report indexes/counts/samples (read-only)
 *   node scripts/diag-auth.js --fix    # also drop stale unique indexes
 *
 * Never prints password hashes, JWTs, API keys, or any private user data.
 */
import mongoose from 'mongoose';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { inspectUserCollection } from '../src/services/authDiagnostics.js';

const FIX = process.argv.includes('--fix');

async function main() {
  await connectDatabase();

  const report = await inspectUserCollection();
  console.log(JSON.stringify(report, null, 2));

  if (report.staleUniqueIndexes.length && FIX) {
    const coll = mongoose.connection.db.collection('users');
    for (const idx of report.staleUniqueIndexes) {
      console.log(`\nDropping stale unique index "${idx.name}" (keys: ${JSON.stringify(idx.key)})`);
      await coll.dropIndex(idx.name);
    }
    console.log('\nStale unique indexes dropped. Registration should now succeed.');
  } else if (report.staleUniqueIndexes.length) {
    console.log('\nStale unique index(es) detected. Run with --fix to drop them.');
  } else {
    console.log('\nNo stale unique indexes found.');
  }

  await disconnectDatabase();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
