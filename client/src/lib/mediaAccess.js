/**
 * Microphone capability detection and permission handling.
 *
 * The ElevenLabs client requests `navigator.mediaDevices.getUserMedia` internally
 * (before the call session is fully established) and does not guard against a
 * missing `navigator.mediaDevices`. On iOS Safari and in embedded/insecure
 * contexts that access throws `undefined is not an object (evaluating
 * 'navigator.mediaDevices.getUserMedia')`. This module centralises the checks so
 * the call screen can fail gracefully with an actionable message instead of
 * crashing into an error screen.
 */

export const MIC_ERROR = {
  UNSUPPORTED: 'unsupported',
  INSECURE_CONTEXT: 'insecure-context',
  PERMISSION_DENIED: 'permission-denied',
  NO_MICROPHONE: 'no-microphone',
  BUSY: 'busy',
  UNKNOWN: 'unknown',
};

const MESSAGES = {
  [MIC_ERROR.UNSUPPORTED]:
    'This browser does not support microphone access. Use the latest version of Safari, Chrome, Firefox or Edge over HTTPS.',
  [MIC_ERROR.INSECURE_CONTEXT]:
    'Microphone access requires a secure (HTTPS) connection. Open this page over HTTPS to start a call.',
  [MIC_ERROR.PERMISSION_DENIED]:
    'Microphone access was blocked. Allow microphone permission for this site in your browser settings, then try again.',
  [MIC_ERROR.NO_MICROPHONE]:
    'No microphone was found. Connect a microphone and try again.',
  [MIC_ERROR.BUSY]:
    'Your microphone is in use by another app. Close other apps using the microphone and try again.',
  [MIC_ERROR.UNKNOWN]: 'Unable to access the microphone. Please try again.',
};

export class MicError extends Error {
  constructor(code, message) {
    super(message || MESSAGES[code] || MESSAGES[MIC_ERROR.UNKNOWN]);
    this.name = 'MicError';
    this.code = code;
  }
}

/**
 * Synchronously check whether the current environment can even try to access the
 * microphone. Never throws.
 */
export function detectMicrophoneSupport() {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const win = typeof window !== 'undefined' ? window : null;

  if (!nav || !win) {
    return { ok: false, code: MIC_ERROR.UNSUPPORTED, message: MESSAGES[MIC_ERROR.UNSUPPORTED] };
  }

  if (win.isSecureContext === false) {
    return {
      ok: false,
      code: MIC_ERROR.INSECURE_CONTEXT,
      message: MESSAGES[MIC_ERROR.INSECURE_CONTEXT],
    };
  }

  if (!nav.mediaDevices || typeof nav.mediaDevices.getUserMedia !== 'function') {
    return { ok: false, code: MIC_ERROR.UNSUPPORTED, message: MESSAGES[MIC_ERROR.UNSUPPORTED] };
  }

  return { ok: true };
}

/**
 * Map a raw `getUserMedia`/session error into a `MicError` (or pass the error
 * through unchanged when it is not microphone-related).
 */
export function mapMediaError(error) {
  if (error instanceof MicError) return error;

  const name = error?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return new MicError(MIC_ERROR.PERMISSION_DENIED);
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return new MicError(MIC_ERROR.NO_MICROPHONE);
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return new MicError(MIC_ERROR.BUSY);
  }
  if (error instanceof TypeError) {
    const msg = String(error?.message || '');
    if (/mediaDevices|getUserMedia/i.test(msg)) {
      return new MicError(MIC_ERROR.UNSUPPORTED);
    }
  }

  return error;
}

/**
 * Request microphone permission and return the granted `MediaStream`.
 * Call this from within a user gesture (tap/click) so iOS Safari can show the
 * permission prompt. Throws a `MicError` on failure.
 */
export async function requestMicrophonePermission() {
  const support = detectMicrophoneSupport();
  if (!support.ok) {
    throw new MicError(support.code, support.message);
  }

  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    throw mapMediaError(error);
  }
}

/**
 * Stop every track on a stream. Safe to call with a null/undefined stream. Used
 * to release probe streams and to clean up after a failed call setup.
 */
export function stopStreamTracks(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  stream.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // Ignore tracks that are already stopped.
    }
  });
}
