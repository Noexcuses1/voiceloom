import env from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import logger from '../../utils/logger.js';

function ensureConfigured() {
  if (!env.deepseek.configured) {
    throw new AppError(
      503,
      'DeepSeek is not configured. Set DEEPSEEK_API_KEY in the server environment to enable group conversations.',
      { code: 'DEEPSEEK_NOT_CONFIGURED' }
    );
  }
}

function parseJson(raw) {
  if (!raw) return {};
  const text = String(raw).trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}

/**
 * Minimal DeepSeek chat completion helper used by the group-conversation
 * orchestrator. Keeps the provider call isolated so it can be swapped.
 */
export async function chat({ system, messages = [], temperature = 0.7, json = false } = {}) {
  ensureConfigured();

  const payload = [];
  if (system) payload.push({ role: 'system', content: system });
  payload.push(...messages);

  const body = {
    model: env.deepseek.model,
    temperature,
    messages: payload,
    max_tokens: 600,
  };
  if (json) body.response_format = { type: 'json_object' };

  const res = await fetch(`${env.deepseek.apiBase}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.deepseek.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {}
    logger.error('DeepSeek chat failed', { status: res.status, detail: detail.slice(0, 240) });
    throw new AppError(502, `DeepSeek request failed (${res.status})`, { code: 'PROVIDER_ERROR' });
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

export async function chatJson({ system, messages = [], temperature = 0.4 }) {
  const content = await chat({ system, messages, temperature, json: true });
  return parseJson(content);
}

export default { chat, chatJson };
