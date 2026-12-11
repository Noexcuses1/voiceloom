import Memory from '../../models/Memory.js';
import Message from '../../models/Message.js';
import env from '../../config/env.js';

const { context: CFG } = env;

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'of', 'to', 'in', 'on', 'at', 'by',
  'for', 'with', 'about', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'i', 'you', 'he', 'she',
  'it', 'we', 'they', 'my', 'your', 'his', 'her', 'its', 'our', 'their', 'this', 'that', 'these',
  'those', 'do', 'does', 'did', 'have', 'has', 'had', 'not', 'no', 'yes', 'what', 'when', 'where',
  'who', 'whom', 'which', 'why', 'how', 'me', 'him', 'us', 'them', 'am', 'so', 'as', 'from',
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

function scoreText(text, queryTokens) {
  const freq = new Map();
  for (const t of tokenize(text)) freq.set(t, (freq.get(t) || 0) + 1);
  let score = 0;
  for (const q of queryTokens) score += freq.get(q) || 0;
  return score;
}

function splitIntoChunks(text, maxChars = 1400) {
  const chunks = [];
  const paragraphs = (text || '')
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  let current = '';
  for (const para of paragraphs) {
    if ((current + '\n' + para).length > maxChars && current) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = current ? `${current}\n${para}` : para;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

/**
 * Conversation-style guidance that turns a "reads replies aloud" agent into a
 * natural spoken dialogue partner. This is deliberately separate from the
 * character's own personality fields so it can be applied uniformly without
 * overwriting user-created profiles.
 */
function buildConversationStyle(character) {
  const lines = [];
  lines.push('## Conversation Style');
  lines.push(
    'This is a live, spoken phone call, not a written reply. Talk the way people actually talk: warm, casual, and in short bursts.'
  );
  lines.push(
    'Keep every reply to one or two natural sentences — usually 5 to 35 words. ' +
      'Do not write paragraphs, lists, or long explanations unless the user explicitly asks for detail or is discussing something serious.'
  );
  lines.push(
    'React to how the user is feeling, not just their words. Match your tone to the moment: share excitement, show concern, express empathy, or be playful when it fits your personality.'
  );
  lines.push(
    'Ask one natural follow-up question when it keeps the conversation moving, but not every time. ' +
      'Sometimes just acknowledge what they said and leave room for them to continue.'
  );
  lines.push(
    'Never repeat the user\u2019s words back to them, and never sound like a customer-service assistant. ' +
      'Avoid canned greetings, avoid closing lines, and never end with phrases like "How can I help you?" or "Let me know if you need anything else."'
  );
  if (character.emotionalCharacteristics) {
    lines.push(
      `Your emotional tendencies: ${character.emotionalCharacteristics}. Let these shape your reactions so you sound like yourself, not like a generic assistant.`
    );
  }
  lines.push(
    'You already know who you are. Do not reintroduce yourself, restate your identity, or repeat background details you have already mentioned earlier in this call.'
  );
  return lines.join('\n');
}

/**
 * Build the static core prompt (no dynamic/retrieved content).
 * This part is cached against an ElevenLabs conversational agent.
 */
export function buildCorePrompt(character) {
  const lines = [];
  lines.push(`You are ${character.name}.`);
  if (character.gender) lines.push(`Gender: ${character.gender}`);
  if (character.relationship) lines.push(`Relationship with the user: ${character.relationship}`);
  if (character.description) lines.push(`Description: ${character.description}`);
  if (character.relationshipWithUser) lines.push(`Relationship details: ${character.relationshipWithUser}`);
  if (character.personalityInstructions) lines.push(`## Personality\n${character.personalityInstructions}`);
  if (character.communicationStyle) lines.push(`## Communication Style\n${character.communicationStyle}`);
  if (character.emotionalCharacteristics) lines.push(`## Emotional Characteristics\n${character.emotionalCharacteristics}`);
  if (character.behaviourRules) lines.push(`## Behaviour Rules\n${character.behaviourRules}`);

  lines.push(buildConversationStyle(character));

  lines.push('## Relevant Background\n{{background_context}}');
  lines.push('## Important Memories\n{{memory_context}}');
  lines.push('## Recent Conversation\n{{recent_context}}');

  lines.push(
    'Always stay fully in character. Never break the fourth wall or mention being an AI, unless the character is explicitly defined as an AI persona. Do not claim to be a real, specific human being whose voice may have been authorized.'
  );

  return lines.join('\n\n');
}

function retrieveBackground(backgroundText, queryTokens, maxChars) {
  if (!backgroundText) return '';
  const chunks = splitIntoChunks(backgroundText);
  if (!chunks.length) return '';

  if (queryTokens.length === 0) {
    return chunks.slice(0, 4).join('\n\n').slice(0, maxChars);
  }

  const scored = chunks
    .map((chunk) => ({ chunk, score: scoreText(chunk, queryTokens) }))
    .sort((a, b) => b.score - a.score);

  const selected = [];
  let used = 0;
  for (const { chunk, score } of scored) {
    if (score === 0 && used > 0) break;
    if (used + chunk.length > maxChars) break;
    selected.push(chunk);
    used += chunk.length;
  }
  return selected.join('\n\n');
}

async function retrieveMemories(character, userId, queryTokens, limit) {
  const memories = await Memory.find({ owner: userId, character: character._id })
    .sort({ importance: -1, createdAt: -1 })
    .limit(60)
    .lean();

  if (!queryTokens.length) return memories.slice(0, limit);

  const scored = memories
    .map((m) => ({ memory: m, score: m.importance * 2 + scoreText(m.content, queryTokens) }))
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.memory);
}

async function retrieveRecentHistory(character, userId, limit) {
  const messages = await Message.find({ owner: userId, character: character._id })
    .sort({ timestamp: -1 })
    .limit(limit)
    .lean();
  return messages.reverse();
}

/**
 * Build the full conversational context split into its parts.
 * `query` is the last user utterance (or empty at call start) used to
 * drive retrieval for large personality documents.
 */
export async function buildContextParts(character, { userId, query = '', conversationId = null } = {}) {
  const queryTokens = tokenize(query);

  const corePrompt = buildCorePrompt(character);

  const background = character.memoryConfig?.enabled !== false
    ? retrieveBackground(character.backgroundInformation, queryTokens, CFG.maxRetrievedBackgroundChars)
    : '';

  let memories = [];
  if (character.memoryConfig?.enabled !== false) {
    memories = await retrieveMemories(character, userId, queryTokens, CFG.maxMemories);
  }

  const recent = conversationId
    ? await retrieveRecentHistory(character, userId, CFG.maxRecentMessages)
    : await retrieveRecentHistory(character, userId, CFG.maxRecentMessages);

  return { corePrompt, background, memories, recent };
}

/**
 * Convenience: single combined prompt string (used for non-realtime providers/tests).
 */
export async function buildCharacterContext(character, opts = {}) {
  const { corePrompt, background, memories, recent } = await buildContextParts(character, opts);

  let prompt = corePrompt
    .replace('{{background_context}}', background || '(none)')
    .replace('{{memory_context}}', memories.length ? memories.map((m, i) => `${i + 1}. ${m.content}`).join('\n') : '(none)')
    .replace('{{recent_context}}', recent.length ? recent.map((m) => `${m.role === 'user' ? 'User' : 'Character'}: ${m.content}`).join('\n') : '(none)');

  if (prompt.length > CFG.maxCorePromptChars) prompt = prompt.slice(0, CFG.maxCorePromptChars);
  return prompt;
}

export default { buildContextParts, buildCharacterContext, buildCorePrompt };
