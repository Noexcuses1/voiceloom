import { apiBaseUrl } from './api';

const HEALTH_PATH = `${apiBaseUrl}/api/health`;

export const WAKE_STEPS = [
  { after: 0, text: 'Waking up your server...' },
  { after: 10, text: 'Starting backend services...' },
  { after: 30, text: 'Almost ready...' },
];

export const WAKE_CONFIG = {
  // ~2 minutes of total polling (Render Free cold starts can take ~1 min).
  maxAttempts: 24,
  intervalMs: 5000,
  requestTimeoutMs: 8000,
};

/**
 * Lightweight health check that returns true when the backend is awake.
 * Uses a short timeout so a sleeping service (or a slow cold start) is
 * treated as "not ready" instead of blocking the UI indefinitely.
 */
export async function checkServerHealth({ timeoutMs = WAKE_CONFIG.requestTimeoutMs } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(HEALTH_PATH, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json().catch(() => null);
    return data?.status === 'ok';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function stepForElapsed(seconds) {
  let current = WAKE_STEPS[0];
  for (const step of WAKE_STEPS) {
    if (seconds >= step.after) current = step;
  }
  return current;
}

/**
 * Polls the backend until it responds or the retry limit is reached.
 * Emits progress via `onStatus`. Returns true when the server is awake.
 */
export async function wakeServer({
  onStatus = () => {},
  maxAttempts = WAKE_CONFIG.maxAttempts,
  intervalMs = WAKE_CONFIG.intervalMs,
  requestTimeoutMs = WAKE_CONFIG.requestTimeoutMs,
} = {}) {
  const startedAt = Date.now();

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const elapsed = (Date.now() - startedAt) / 1000;
    const step = stepForElapsed(elapsed);

    onStatus({
      type: 'checking',
      attempt,
      message: step.text,
      progress: Math.min(attempt / maxAttempts, 1),
    });

    if (await checkServerHealth({ timeoutMs: requestTimeoutMs })) {
      onStatus({ type: 'ready', message: 'Server is ready!', progress: 1 });
      return true;
    }

    if (attempt < maxAttempts) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }

  onStatus({
    type: 'failed',
    message: 'Could not wake the server. Please try again.',
    progress: 1,
  });
  return false;
}
