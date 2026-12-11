import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  MIC_ERROR,
  MicError,
  detectMicrophoneSupport,
  mapMediaError,
  requestMicrophonePermission,
  stopStreamTracks,
} from './mediaAccess';

const SECURE_WINDOW = { isSecureContext: true };

function stubEnvironment({ mediaDevices, isSecureContext = true } = {}) {
  vi.stubGlobal('window', { isSecureContext });
  vi.stubGlobal('navigator', { mediaDevices });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('detectMicrophoneSupport', () => {
  it('reports unsupported when navigator.mediaDevices is missing', () => {
    stubEnvironment({ mediaDevices: undefined });
    const result = detectMicrophoneSupport();
    expect(result.ok).toBe(false);
    expect(result.code).toBe(MIC_ERROR.UNSUPPORTED);
  });

  it('reports unsupported when getUserMedia is missing', () => {
    stubEnvironment({ mediaDevices: {} });
    const result = detectMicrophoneSupport();
    expect(result.ok).toBe(false);
    expect(result.code).toBe(MIC_ERROR.UNSUPPORTED);
  });

  it('reports insecure context when isSecureContext is false', () => {
    stubEnvironment({
      mediaDevices: { getUserMedia: () => {} },
      isSecureContext: false,
    });
    const result = detectMicrophoneSupport();
    expect(result.ok).toBe(false);
    expect(result.code).toBe(MIC_ERROR.INSECURE_CONTEXT);
  });

  it('reports ok in a secure context with getUserMedia available', () => {
    stubEnvironment({ mediaDevices: { getUserMedia: () => {} } });
    expect(detectMicrophoneSupport().ok).toBe(true);
  });

  it('does not throw when window/navigator are undefined (e.g. SSR)', () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('navigator', undefined);
    expect(detectMicrophoneSupport().ok).toBe(false);
  });
});

describe('requestMicrophonePermission', () => {
  it('returns the granted stream on success', async () => {
    const stream = { getTracks: () => [] };
    stubEnvironment({ mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(stream) } });
    await expect(requestMicrophonePermission()).resolves.toBe(stream);
  });

  it('throws a permission-denied MicError on NotAllowedError', async () => {
    const err = new Error('blocked');
    err.name = 'NotAllowedError';
    stubEnvironment({ mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(err) } });

    const caught = await requestMicrophonePermission().catch((e) => e);
    expect(caught).toBeInstanceOf(MicError);
    expect(caught.code).toBe(MIC_ERROR.PERMISSION_DENIED);
  });

  it('throws a no-microphone MicError on NotFoundError', async () => {
    const err = new Error('no device');
    err.name = 'NotFoundError';
    stubEnvironment({ mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(err) } });

    const caught = await requestMicrophonePermission().catch((e) => e);
    expect(caught.code).toBe(MIC_ERROR.NO_MICROPHONE);
  });

  it('throws an unsupported MicError when mediaDevices is missing', async () => {
    stubEnvironment({ mediaDevices: undefined });
    const caught = await requestMicrophonePermission().catch((e) => e);
    expect(caught).toBeInstanceOf(MicError);
    expect(caught.code).toBe(MIC_ERROR.UNSUPPORTED);
  });
});

describe('mapMediaError', () => {
  it('maps the raw undefined.mediaDevices TypeError to unsupported', () => {
    const err = new TypeError(
      "undefined is not an object (evaluating 'navigator.mediaDevices.getUserMedia')"
    );
    const mapped = mapMediaError(err);
    expect(mapped).toBeInstanceOf(MicError);
    expect(mapped.code).toBe(MIC_ERROR.UNSUPPORTED);
  });

  it('passes through non-media errors unchanged', () => {
    const err = new Error('HTTP 502');
    expect(mapMediaError(err)).toBe(err);
  });
});

describe('stopStreamTracks', () => {
  it('stops every track on the stream', () => {
    const stop = vi.fn();
    const stream = { getTracks: () => [{ stop }, { stop }] };
    stopStreamTracks(stream);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('is a no-op for null or trackless streams', () => {
    expect(() => stopStreamTracks(null)).not.toThrow();
    expect(() => stopStreamTracks({ getTracks: () => [] })).not.toThrow();
  });

  it('ignores tracks that throw while stopping', () => {
    const stream = {
      getTracks: () => [
        { stop: () => { throw new Error('already stopped'); } },
        { stop: vi.fn() },
      ],
    };
    expect(() => stopStreamTracks(stream)).not.toThrow();
  });
});
