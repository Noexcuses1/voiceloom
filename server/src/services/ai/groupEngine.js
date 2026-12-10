import env from '../../config/env.js';
import Memory from '../../models/Memory.js';
import deepseek from './deepseek.js';
import * as elevenlabs from '../voice/elevenlabs.js';
import logger from '../../utils/logger.js';

const CFG = env.group;

function effectiveVoiceId(character) {
  return character.voice?.providerVoiceId || character.premadeVoiceId || '';
}

function shortName(character) {
  return character.name?.split(/\s+/)[0] || character.name || '';
}

/**
 * Build the private, character-specific system prompt for a group turn.
 * Only this character's own memories/personality are injected; the shared
 * group transcript is passed separately so private memories never leak.
 */
function buildCharacterPrompt(character, memories) {
  const lines = [];
  lines.push(`You are ${character.name}.`);
  if (character.relationship) lines.push(`Your relationship to the user: ${character.relationship}.`);
  if (character.gender) lines.push(`Your gender: ${character.gender}.`);
  if (character.description) lines.push(`Description: ${character.description}`);
  if (character.personalityInstructions) lines.push(`## Personality\n${character.personalityInstructions}`);
  if (character.communicationStyle) lines.push(`## Communication Style\n${character.communicationStyle}`);
  if (character.emotionalCharacteristics) lines.push(`## Emotional Characteristics\n${character.emotionalCharacteristics}`);
  if (character.behaviourRules) lines.push(`## Behaviour Rules\n${character.behaviourRules}`);
  if (character.backgroundInformation) {
    lines.push(`## Background\n${character.backgroundInformation.slice(0, 1200)}`);
  }

  if (memories.length) {
    lines.push('## Private memories about the user (known only to you)');
    memories.forEach((m, i) => lines.push(`${i + 1}. ${m.content}`));
  }

  lines.push(
    `You are in a group conversation with the user and other AI characters. ` +
      `Stay fully in character. Keep your reply short (1-3 sentences). ` +
      `Never speak for another character or describe other characters' thoughts. ` +
      `Do not break character or mention being an AI.`
  );

  return lines.join('\n\n');
}

function formatTranscript(messages) {
  const recent = messages.slice(-CFG.maxTranscriptMessages);
  return recent
    .map((m) => `${m.characterName || 'User'}: ${m.content}`)
    .join('\n');
}

function cleanReply(raw, character) {
  let text = (raw || '').trim();
  // Strip a leading "Name:" prefix the model sometimes adds.
  const names = [character.name, shortName(character)].filter(Boolean);
  for (const n of names) {
    const prefix = `${n}:`;
    if (text.toLowerCase().startsWith(prefix.toLowerCase())) {
      text = text.slice(prefix.length).trim();
      break;
    }
  }
  return text.slice(0, CFG.maxReplyChars);
}

async function generateReply(character, transcriptText) {
  let memories = [];
  if (character.memoryConfig?.enabled !== false) {
    memories = await Memory.find({ owner: character.owner, character: character._id })
      .sort({ importance: -1, createdAt: -1 })
      .limit(8)
      .lean();
  }

  const system = buildCharacterPrompt(character, memories);
  const content = await deepseek.chat({
    system,
    messages: [
      { role: 'user', content: `Group conversation so far:\n${transcriptText}\n\nNow reply in character as ${character.name}.` },
    ],
    temperature: 0.85,
  });
  return cleanReply(content, character);
}

async function askDirector(characters, transcriptText, exclude = new Set()) {
  const candidates = characters.filter((c) => !exclude.has(c._id.toString()));
  if (!candidates.length) return null;

  const nameList = candidates.map((c) => c.name).join(', ');
  const system =
    `You are the turn director for a group conversation. ` +
    `Participants: ${nameList}. Decide which single participant should reply next to keep the conversation natural, or end it. ` +
    `Respond ONLY with JSON: {"speaker": "<exact participant name>"} or {"speaker": null}.`;

  const parsed = await deepseek.chatJson({
    system,
    messages: [{ role: 'user', content: `Recent conversation:\n${transcriptText}` }],
    temperature: 0.4,
  });

  const name = typeof parsed?.speaker === 'string' ? parsed.speaker.trim() : null;
  if (!name) return null;
  return candidates.find((c) => c.name.toLowerCase() === name.toLowerCase()) || null;
}

async function synthesizeAudio(character, text) {
  const voiceId = effectiveVoiceId(character);
  if (!voiceId) return '';
  try {
    const { buffer, contentType } = await elevenlabs.textToSpeech(voiceId, text);
    if (!buffer || !buffer.length) return '';
    return `data:${contentType};base64,${buffer.toString('base64')}`;
  } catch (err) {
    logger.warn('Group TTS failed, continuing without audio', {
      character: character.name,
      error: err.message,
    });
    return '';
  }
}

/**
 * Orchestrate one round of a group conversation after a user message.
 * Returns an ordered array of assistant messages (text + optional audio).
 *
 * @param {object[]} characters - populated Character docs (with .voice)
 * @param {object[]} messages - full ordered transcript including the new user message
 * @param {string|null} addressedCharacterId - optional character the user addressed directly
 */
export async function orchestrateRound({ characters, messages, addressedCharacterId = null }) {
  let transcriptText = formatTranscript(messages);
  const result = [];
  const usedSpeakers = new Set();

  let speaker = null;
  if (addressedCharacterId) {
    speaker = characters.find((c) => c._id.toString() === addressedCharacterId) || null;
    if (speaker) usedSpeakers.add(speaker._id.toString());
  }

  for (let turn = 0; turn < CFG.maxTurns; turn++) {
    if (!speaker) {
      speaker = await askDirector(characters, transcriptText, usedSpeakers);
      if (!speaker) break;
      usedSpeakers.add(speaker._id.toString());
    }

    const reply = await generateReply(speaker, transcriptText);
    if (!reply) {
      speaker = null;
      continue;
    }

    const audioDataUri = await synthesizeAudio(speaker, reply);

    const message = {
      speaker: 'assistant',
      character: speaker._id,
      characterName: speaker.name,
      content: reply,
      audioDataUri,
      timestamp: new Date(),
    };
    result.push(message);
    transcriptText += `\n${speaker.name}: ${reply}`;

    speaker = null;
  }

  return result;
}

export default { orchestrateRound, effectiveVoiceId };
