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

async function handleResponse(res, label) {
  if (res.ok) return res;

  let detail = '';
  try {
    const data = await res.json();
    detail = data?.detail?.message || data?.detail || JSON.stringify(data);
  } catch {
    detail = await res.text().catch(() => '');
  }

  logger.error(`ElevenLabs ${label} failed`, { status: res.status, detail });
  throw new AppError(
    res.status >= 500 ? 502 : 400,
    `ElevenLabs ${label} failed: ${truncate(detail, 240)}`,
    { code: 'PROVIDER_ERROR', status: res.status }
  );
}

function truncate(s, n) {
  return s && s.length > n ? `${s.slice(0, n)}…` : s;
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
  await handleResponse(res, 'voice cloning');

  const data = await res.json();
  if (!data.voice_id) {
    throw new AppError(502, 'ElevenLabs did not return a voice id');
  }
  return data.voice_id;
}

export async function getVoice(voiceId) {
  const res = await request(`/v1/voices/${voiceId}`);
  await handleResponse(res, 'get voice');
  return res.json();
}

export async function deleteVoice(voiceId) {
  const res = await request(`/v1/voices/${voiceId}`, { method: 'DELETE' });
  await handleResponse(res, 'delete voice');
  return res.json();
}

export async function listVoices() {
  const res = await request('/v1/voices');
  await handleResponse(res, 'list voices');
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
  await handleResponse(res, 'text-to-speech');

  const buffer = Buffer.from(await res.arrayBuffer());
  const contentType = res.headers.get('content-type') || 'audio/mpeg';
  return { buffer, contentType };
}

export async function createAgent(agentConfig) {
  const res = await request('/v1/convai/agents/create', {
    method: 'POST',
    body: agentConfig,
  });
  await handleResponse(res, 'agent creation');
  const data = await res.json();
  if (!data.agent_id) {
    throw new AppError(502, 'ElevenLabs did not return an agent id');
  }
  return data.agent_id;
}

export async function getAgent(agentId) {
  const res = await request(`/v1/convai/agents/${agentId}`);
  await handleResponse(res, 'get agent');
  return res.json();
}

export async function deleteAgent(agentId) {
  const res = await request(`/v1/convai/agents/${agentId}`, { method: 'DELETE' });
  await handleResponse(res, 'delete agent');
  return res.json();
}

/**
 * Obtain a short-lived conversation token for the WebRTC client connection.
 */
export async function getConversationToken(agentId) {
  const res = await request(`/v1/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`);
  await handleResponse(res, 'conversation token');
  const data = await res.json();
  if (!data.token) {
    throw new AppError(502, 'ElevenLabs did not return a conversation token');
  }
  return data.token;
}
