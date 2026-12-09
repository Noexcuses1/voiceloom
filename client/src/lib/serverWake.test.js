import { describe, it, expect, vi, afterEach } from 'vitest';
import { checkServerHealth, wakeServer } from './serverWake';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function mockHealthResponses(sequence) {
  let i = 0;
  globalThis.fetch = vi.fn(() => {
    const ok = typeof sequence === 'function' ? sequence(i) : sequence[i++ % sequence.length];
    return Promise.resolve({
      ok: Boolean(ok),
      status: ok ? 200 : 503,
      json: () => Promise.resolve({ status: ok ? 'ok' : 'starting' }),
    });
  });
}

describe('checkServerHealth', () => {
  it('returns true when the backend responds ok', async () => {
    mockHealthResponses([true]);
    await expect(checkServerHealth({ timeoutMs: 1000 })).resolves.toBe(true);
  });

  it('returns false when the backend responds with a non-ok status', async () => {
    mockHealthResponses([false]);
    await expect(checkServerHealth({ timeoutMs: 1000 })).resolves.toBe(false);
  });

  it('returns false on a network error (sleeping server)', async () => {
    globalThis.fetch = vi.fn(() => Promise.reject(new Error('ECONNREFUSED')));
    await expect(checkServerHealth({ timeoutMs: 1000 })).resolves.toBe(false);
  });

  it('returns false when the payload is malformed', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) })
    );
    await expect(checkServerHealth({ timeoutMs: 1000 })).resolves.toBe(false);
  });
});

describe('wakeServer', () => {
  it('returns true immediately when the server is already awake', async () => {
    mockHealthResponses([true]);
    const ok = await wakeServer({ maxAttempts: 5, intervalMs: 5, requestTimeoutMs: 1000 });
    expect(ok).toBe(true);
  });

  it('keeps polling and returns true once the server wakes', async () => {
    mockHealthResponses([false, false, false, true]);
    const statuses = [];
    const ok = await wakeServer({
      maxAttempts: 6,
      intervalMs: 5,
      requestTimeoutMs: 1000,
      onStatus: ({ type, message }) => statuses.push({ type, message }),
    });
    expect(ok).toBe(true);
    expect(statuses.at(-1).type).toBe('ready');
    expect(statuses.at(-1).message).toBe('Server is ready!');
  });

  it('returns false after exhausting retries', async () => {
    mockHealthResponses([false]);
    const ok = await wakeServer({ maxAttempts: 3, intervalMs: 5, requestTimeoutMs: 1000 });
    expect(ok).toBe(false);
  });

  it('reports a failure status when the server never wakes', async () => {
    mockHealthResponses([false]);
    const statuses = [];
    const ok = await wakeServer({
      maxAttempts: 2,
      intervalMs: 5,
      requestTimeoutMs: 1000,
      onStatus: ({ type, message }) => statuses.push({ type, message }),
    });
    expect(ok).toBe(false);
    expect(statuses.at(-1).type).toBe('failed');
  });
});
