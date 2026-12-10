import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';

// Control index creation explicitly so the tests are deterministic.
mongoose.set('autoIndex', false);
// Fail fast (instead of buffering) when the connection drops, so the
// database-failure test exercises a real error path quickly.
mongoose.set('bufferCommands', false);

let mongod;
let server;
let baseUrl;

async function usersColl() {
  return mongoose.connection.db.collection('users');
}

async function ensureUsernameIndex() {
  const coll = await usersColl();
  // createIndex also creates the collection if it does not exist yet, and is
  // idempotent for an identical (name + key + options) index.
  await coll.createIndex({ username: 1 }, { unique: true, name: 'username_1' });
}

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await ensureUsernameIndex();

  const app = createApp();
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  // Clear documents but keep the username index. (Dropping/recreating indexes
  // each time can let MongoDB drop the collection entirely and break listIndexes.)
  await (await usersColl()).deleteMany({});
});

async function post(path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('register a brand-new user succeeds', async () => {
  const { status, data } = await post('/api/auth/register', {
    username: 'alice',
    password: 'supersecret1',
  });
  assert.equal(status, 201);
  assert.equal(data.success, true);
  assert.ok(data.token);
  assert.equal(data.user.username, 'alice');
  assert.ok(!('passwordHash' in data.user));
});

test('register a second user with a different username succeeds', async () => {
  await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const { status, data } = await post('/api/auth/register', {
    username: 'bob',
    password: 'anothersecret2',
  });
  assert.equal(status, 201);
  assert.equal(data.user.username, 'bob');
});

test('rejects a duplicate username (case-insensitive)', async () => {
  await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const { status } = await post('/api/auth/register', {
    username: 'ALICE',
    password: 'otherpassword3',
  });
  assert.equal(status, 409);
});

test('login immediately after registration works', async () => {
  await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const { status, data } = await post('/api/auth/login', {
    username: 'alice',
    password: 'supersecret1',
  });
  assert.equal(status, 200);
  assert.ok(data.token);
  assert.equal(data.user.username, 'alice');
});

test('login with an incorrect password fails with 401', async () => {
  await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const { status } = await post('/api/auth/login', {
    username: 'alice',
    password: 'wrongpassword',
  });
  assert.equal(status, 401);
});

test('normalizes username case on register and login', async () => {
  const reg = await post('/api/auth/register', { username: 'Alice', password: 'supersecret1' });
  assert.equal(reg.data.user.username, 'alice');

  const login = await post('/api/auth/login', { username: 'ALICE', password: 'supersecret1' });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.username, 'alice');
});

test('trims whitespace from the username', async () => {
  const { data } = await post('/api/auth/register', {
    username: '   bob   ',
    password: 'supersecret1',
  });
  assert.equal(data.user.username, 'bob');
});

test('persists a hashed password (never plaintext)', async () => {
  await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const doc = await (await usersColl()).findOne({ username: 'alice' });
  assert.ok(doc.passwordHash);
  assert.notEqual(doc.passwordHash, 'supersecret1');
  assert.ok(doc.passwordHash.startsWith('$2'));
});

test('authenticated /me returns the user', async () => {
  const reg = await post('/api/auth/register', { username: 'alice', password: 'supersecret1' });
  const res = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${reg.data.token}` },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.user.username, 'alice');
});

test('missing or invalid required fields return 400', async () => {
  const missingUsername = await post('/api/auth/register', { password: 'supersecret1' });
  assert.equal(missingUsername.status, 400);

  const missingPassword = await post('/api/auth/register', { username: 'alice' });
  assert.equal(missingPassword.status, 400);

  const shortPassword = await post('/api/auth/register', { username: 'alice', password: 'short' });
  assert.equal(shortPassword.status, 400);

  const shortUsername = await post('/api/auth/register', { username: 'ab', password: 'supersecret1' });
  assert.equal(shortUsername.status, 400);

  const invalidUsername = await post('/api/auth/register', { username: 'has space', password: 'supersecret1' });
  assert.equal(invalidUsername.status, 400);
});

test('a stale unique index on another field is reported as 503, not 409', async () => {
  // First user registers fine (collection empty).
  await post('/api/auth/register', { username: 'carol', password: 'supersecret1' });

  // Simulate the production bug: a leftover unique index on a field the schema
  // no longer has. Every new document misses `email` => null => collision.
  const coll = await usersColl();
  await coll.createIndex({ email: 1 }, { unique: true, name: 'email_1' });

  try {
    const res = await post('/api/auth/register', { username: 'dave', password: 'supersecret2' });
    // Not a "username taken" 409 — it's a server misconfiguration.
    assert.equal(res.status, 503);
  } finally {
    // Clean up so the stale index does not leak into other tests.
    await coll.dropIndex('email_1').catch(() => {});
  }

  const ok = await post('/api/auth/register', { username: 'dave', password: 'supersecret2' });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.user.username, 'dave');
});

test('a database connection failure is reported as 500, not 409 or 401', async () => {
  await mongoose.disconnect();
  try {
    const reg = await post('/api/auth/register', { username: 'eve', password: 'supersecret1' });
    assert.equal(reg.status, 500);

    const login = await post('/api/auth/login', { username: 'eve', password: 'supersecret1' });
    assert.equal(login.status, 500);
  } finally {
    await mongoose.connect(mongod.getUri());
  }
});
