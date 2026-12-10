import env from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import logger from '../../utils/logger.js';

const BASE = env.elevenlabs.apiBase;

function ensureConfigured() {
  if (!env.elevenlabs.configured) {
    throw new AppError(
      503,
      'ElevenLabs is not configured. Set ELEVENLABS_API_KEY in the server environment to enable voice features.',
      { code: 'PROVIDER_NOT_CONFIGURED' }
    );
  }
}

async function request(path, { method = 'GET', body, json = true, headers = {}, isForm = false } = {}) {
  ensureConfigured();

  const url = `${BASE}${path}`;
  const opts = {
    method,
    headers: {
      'xi-api-key': env.elevenlabs.apiKey,
      ...headers,
    },
  };

  if (body !== undefined && body !== null) {
    if (isForm) {
      opts.body = body; // FormData
    } else if (json) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    } else {
      opts.body = body;
    }
  }

  const res = await fetch(url, opts);
  return res;
}

/**
 * Turn an ElevenLabs `detail` payload (string, object or FastAPI validation
 * array) into a readable, non-sensitive message for logs and user-facing errors.
 */
function formatProviderDetail(detail) {
  if (detail == null) return '';
  if (typeof detail === 'string') return detail;

  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === 'object') {
          const loc = Array.isArray(item.loc)
            ? item.loc.filter((l) => typeof l === 'string').join('.')
            : '';
          const msg = item.msg || item.message || '';
          if (msg && loc) return `${loc}: ${msg}`;
          if (msg) return msg;
          try {
            return JSON.stringify(item);
          } catch {
            return String(item);
          }
        }
        return String(item);
      })
      .filter(Boolean)
      .join('; ');
  }

  if (typeof detail === 'object') {
    if (typeof detail.message === 'string' && detail.message) return detail.message;
    if (typeof detail.status === 'string' && typeof detail.message === 'string') {
      return `${detail.status}: ${detail.message}`;
    }
    try {
      return JSON.stringify(detail);
    } catch {
      return String(detail);
    }
  }

  return String(detail);
}

async function handleResponse(res, label, endpoint) {
  if (res.ok) return res;

  let raw = '';
  try {
    raw = await res.text();
  } catch {
    raw = '';
  }

  let parsed = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  const detail = parsed
    ? parsed.detail !== undefined
      ? parsed.detail
      : parsed.error !== undefined
        ? parsed.error
        : parsed
    : null;
  const providerDetail = formatProviderDetail(detail) || raw.slice(0, 500);

  // Never log the API key, auth headers, or user data — only the endpoint,
  // HTTP status and provider's own error detail.
  logger.error('ElevenLabs request failed', {
    endpoint,
    status: res.status,
    detail: providerDetail,
  });

  const message = `ElevenLabs ${label} failed (HTTP ${res.status})${
    providerDetail ? `: ${providerDetail}` : ''
  }`;

  throw new AppError(res.status >= 500 ? 502 : 400, truncate(message, 500), {
    code: 'PROVIDER_ERROR',
    status: res.status,
    endpoint,
    providerDetail: truncate(providerDetail, 2000),
  });
}

function truncate(s, n) {
  if (s == null) return '';
  const str = String(s);
  return str.length > n ? `${str.slice(0, n)}…` : str;
}

/**
 * Clone a voice from an audio buffer. Returns the ElevenLabs voice id.
 */
export async function cloneVoice({ name, audioBuffer, fileName, description, consentNote }) {
  ensureConfigured();

  const form = new FormData();
  form.append('name', name || 'Character Voice');
  form.append('description', description || `Voice created from ${fileName}`);
  form.append('labels', JSON.stringify({ source: 'ai-character-platform', consent: consentNote || 'user-provided' }));
  form.append('remove_background_noise', 'true');

  const ext = (fileName?.split('.').pop() || 'mp3').toLowerCase();
  const type = ext === 'wav' ? 'audio/wav' : ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
  form.append('files', new Blob([audioBuffer], { type }), fileName || `sample.${ext}`);

  const res = await request('/v1/voices/add', { method: 'POST', body: form, isForm: true });
  await handleResponse(res, 'voice cloning', '/v1/voices/add');

  const data = await res.json();
  if (!data.voice_id) {
    throw new AppError(502, 'ElevenLabs did not return a voice id');
  }
  return data.voice_id;
}

export async function getVoice(voiceId) {
  const res = await request(`/v1/voices/${voiceId}`);
  await handleResponse(res, 'get voice', `/v1/voices/${voiceId}`);
  return res.json();
}

export async function deleteVoice(voiceId) {
  const res = await request(`/v1/voices/${voiceId}`, { method: 'DELETE' });
  await handleResponse(res, 'delete voice', `/v1/voices/${voiceId}`);
  return res.json();
}

export async function listVoices() {
  const res = await request('/v1/voices');
  await handleResponse(res, 'list voices', '/v1/voices');
  return res.json();
}

/**
 * Synthesize speech preview using the given voice. Returns raw audio bytes + content type.
 */
export async function textToSpeech(voiceId, text) {
  const res = await request(`/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    body: {
      text: text || 'Hello! This is a preview of my voice.',
      model_id: env.elevenlabs.ttsSynthesisModel,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    },
  });
  await handleResponse(res, 'text-to-speech', `/v1/text-to-speech/${voiceId}`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || 'audio/mpeg';
  return { buffer, contentType };
}

export async function createAgent(agentConfig) {
  const res = await request('/v1/convai/agents/create', {
    method: 'POST',
    body: agentConfig,
  });
  await handleResponse(res, 'agent creation', '/v1/convai/agents/create');
  const data = await res.json();
  if (!data.agent_id) {
    throw new AppError(502, 'ElevenLabs did not return an agent id');
  }
  return data.agent_id;
}

export async function getAgent(agentId) {
  const res = await request(`/v1/convai/agents/${agentId}`);
  await handleResponse(res, 'get agent', `/v1/convai/agents/${agentId}`);
  return res.json();
}

export async function deleteAgent(agentId) {
  const res = await request(`/v1/convai/agents/${agentId}`, { method: 'DELETE' });
  await handleResponse(res, 'delete agent', `/v1/convai/agents/${agentId}`);
  return res.json();
}

/**
 * Obtain a short-lived conversation token for the WebRTC client connection.
 */
export async function getConversationToken(agentId) {
  const endpoint = `/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`;
  const res = await request(endpoint);
  await handleResponse(res, 'conversation token', endpoint);
  const data = await res.json();
  if (!data.token) {
    throw new AppError(502, 'ElevenLabs did not return a conversation token');
  }
  return data.token;
}
