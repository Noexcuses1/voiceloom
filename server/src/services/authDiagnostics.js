import mongoose from 'mongoose';

/**
 * The only unique indexes that legitimately belong on the `users` collection
 * are `_id` (implicit) and `username`. Any other unique index is stale — it
 * will collide on `null`/missing values for every new document and make every
 * registration fail with a duplicate-key (11000) error.
 */
export function findStaleUniqueIndexes(indexes = []) {
  return indexes.filter((idx) => {
    if (!idx.unique) return false;
    const keys = Object.keys(idx.key || {});
    if (keys.length === 1 && keys[0] === '_id') return false;
    if (keys.length === 1 && keys[0] === 'username') return false;
    return true;
  });
}

/**
 * Inspect the live `users` collection and report everything an operator needs
 * to diagnose a registration 409: database name, document count, all indexes,
 * stale unique indexes, and a redacted sample of usernames (never hashes).
 */
export async function inspectUserCollection() {
  const db = mongoose.connection.db;
  if (!db) throw new Error('Not connected to MongoDB');

  const coll = db.collection('users');
  const count = await coll.countDocuments();
  const indexes = await coll.indexes();
  const stale = findStaleUniqueIndexes(indexes);

  const samples = await coll
    .find({}, { projection: { username: 1, createdAt: 1 } })
    .sort({ createdAt: -1 })
    .limit(10)
    .toArray();

  return {
    databaseName: db.databaseName,
    count,
    indexes: indexes.map((i) => ({ name: i.name, key: i.key, unique: !!i.unique })),
    staleUniqueIndexes: stale.map((i) => ({ name: i.name, key: i.key })),
    sampleUsernames: samples.map((s) => ({ username: s.username, createdAt: s.createdAt })),
  };
}
