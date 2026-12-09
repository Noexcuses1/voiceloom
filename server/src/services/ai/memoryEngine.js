import env from '../../config/env.js';
import Memory from '../../models/Memory.js';
import logger from '../../utils/logger.js';

/**
 * Extract long-term memory candidates from a call transcript.
 * Uses DeepSeek when configured; otherwise falls back to a lightweight
 * keyword heuristic that captures statements of preference/identity.
 */
export async function extractMemories(character, userId, transcript, { conversationId = null } = {}) {
  const text = (transcript || [])
    .map((t) => `${t.role === 'user' ? 'User' : 'Character'}: ${t.content}`)
    .join('\n')
    .trim();

  if (!text) return [];

  let candidates = [];
  if (env.deepseek.configured) {
    candidates = await extractWithDeepSeek(character, text);
  }
  candidates = candidates.concat(extractHeuristic(character, text));

  const unique = dedupe(candidates);
  const created = [];
  for (const c of unique.slice(0, 6)) {
    const memory = await Memory.create({
      owner: userId,
      character: character._id,
      content: c.content.slice(0, 4000),
      type: c.type,
      importance: c.importance,
      source: 'call',
      conversation: conversationId,
    });
    created.push(memory);
  }
  return created;
}

async function extractWithDeepSeek(character, text) {
  try {
    const res = await fetch(`${env.deepseek.apiBase}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.deepseek.apiKey}`,
      },
      body: JSON.stringify({
        model: env.deepseek.model,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content: `You extract durable facts about the user from a conversation transcript with an AI character named "${character.name}". Return a JSON array of up to 6 memories. Each item: {"content": string (third-person, self-contained), "type": "fact"|"preference"|"event", "importance": number 0..1}. Only include genuinely useful, lasting facts. Return only the JSON array.`,
          },
          { role: 'user', content: text.slice(0, 12000) },
        ],
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) throw new Error(`DeepSeek status ${res.status}`);
    const data = await res.json();
    const raw = data.choices?.[0]?.message?.content || '{}';
    const parsed = parseJson(raw);
    const arr = Array.isArray(parsed) ? parsed : parsed.memories || [];
    return arr
      .filter((m) => m && typeof m.content === 'string' && m.content.trim())
      .map((m) => ({
        content: m.content.trim(),
        type: ['fact', 'preference', 'event', 'summary'].includes(m.type) ? m.type : 'fact',
        importance: clamp(typeof m.importance === 'number' ? m.importance : 0.5),
      }));
  } catch (err) {
    logger.warn('DeepSeek memory extraction failed, falling back to heuristic', { error: err.message });
    return [];
  }
}

function parseJson(raw) {
  if (!raw) return {};
  const text = String(raw).trim();
  // DeepSeek may wrap the payload in markdown fences or prepend prose.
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

function extractHeuristic(character, text) {
  const patterns = [
    { re: /\b(?:my|our|the user's)?\s*(?:name is|i am|i'm)\s+([^.\n]{3,60})/gi, type: 'fact', importance: 0.7 },
    { re: /\bi (?:love|like|enjoy|prefer|hate|dislike)\s+([^.\n]{3,80})/gi, type: 'preference', importance: 0.6 },
    { re: /\bmy (?:favorite|favourite)\s+([^.\n]{3,80})/gi, type: 'preference', importance: 0.6 },
    { re: /\bi (?:work|study|live|was born)\s+([^.\n]{3,80})/gi, type: 'fact', importance: 0.55 },
  ];

  const out = [];
  for (const { re, type, importance } of patterns) {
    let m;
    while ((m = re.exec(text)) !== null) {
      const content = `The user said: ${m[0].trim()}`;
      out.push({ content: content.slice(0, 220), type, importance });
    }
  }
  return out;
}

function dedupe(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const key = it.content.toLowerCase().replace(/\s+/g, ' ').slice(0, 80);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

function clamp(n) {
  return Math.max(0, Math.min(1, n));
}

export default { extractMemories };
