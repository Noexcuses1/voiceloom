import crypto from 'node:crypto';
import env from '../../config/env.js';
import { AppError } from '../../utils/errors.js';
import { buildContextParts, buildCorePrompt } from './contextEngine.js';
import * as elevenlabs from '../voice/elevenlabs.js';

function hashPrompt(prompt) {
  return crypto.createHash('sha256').update(prompt).digest('hex').slice(0, 24);
}

function capString(s, max = 4000) {
  if (!s) return '';
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

function formatMemories(memories) {
  return memories.map((m, i) => `${i + 1}. ${m.content}`).join('\n');
}

function formatRecent(messages) {
  return messages.map((m) => `${m.role === 'user' ? 'User' : 'Character'}: ${m.content}`).join('\n');
}

/**
 * Build the agent config payload for ElevenLabs conversational AI.
 */
function buildAgentConfig(character, corePrompt) {
  const tts = {
    model_id: env.elevenlabs.ttsModel,
    agent_output_audio_format: 'pcm_24000',
    stability: 0.5,
    similarity_boost: 0.75,
  };

  // Prefer the character's cloned voice, then a premade/shared voice. Omit the
  // field entirely (ElevenLabs default voice) only when the character has none.
  const voiceId = character.voice?.providerVoiceId || character.premadeVoiceId || '';
  if (voiceId) tts.voice_id = voiceId;

  return {
    name: `${character.name} — AI Character Platform (${character._id.toString()})`,
    conversation_config: {
      agent: {
        prompt: {
          prompt: corePrompt,
          llm: env.elevenlabs.llm,
          temperature: 0.75,
        },
        first_message: character.greeting || '',
        language: 'en',
      },
      asr: {
        provider: 'elevenlabs',
        user_input_audio_format: 'pcm_16000',
      },
      tts,
      turn: {
        turn_timeout: env.elevenlabs.turnTimeoutSec,
        turn_eagerness: 'normal',
        speculative_turn: true,
      },
      conversation: {
        max_duration_seconds: 3600,
        client_events: [
          'audio',
          'interruption',
          'user_transcript',
          'agent_response',
          'agent_response_correction',
        ],
      },
    },
    platform_settings: {
      auth: { enable_auth: true },
      privacy: { record_voice: false, delete_transcript_and_pii: true },
    },
  };
}

/**
 * Ensure a conversational agent exists for this character + voice combination.
 * Returns the agent id. Regenerates the agent when the core prompt changes.
 */
export async function ensureAgent(character) {
  // Cap the system prompt so an extremely long personality document cannot
  // exceed ElevenLabs' prompt limits and fail agent creation.
  const rawPrompt = buildCorePrompt(character);
  const corePrompt =
    rawPrompt.length > env.context.maxCorePromptChars
      ? rawPrompt.slice(0, env.context.maxCorePromptChars)
      : rawPrompt;

  const voiceId = character.voice?.providerVoiceId || character.premadeVoiceId || 'novoice';
  const hash = hashPrompt(`${corePrompt}||voice:${voiceId}`);

  if (character.providerAgentId && character.agentPromptHash === hash) {
    return character.providerAgentId;
  }

  const agentId = await elevenlabs.createAgent(buildAgentConfig(character, corePrompt));

  character.providerAgentId = agentId;
  character.agentPromptHash = hash;
  await character.save();

  return agentId;
}

/**
 * Prepare a real-time call for a character.
 * Returns everything the WebRTC client needs to connect.
 */
export async function prepareRealtimeCall(character, { userId, conversationId = null } = {}) {
  if (!env.elevenlabs.configured) {
    throw new AppError(
      503,
      'Real-time calling is not configured. Set ELEVENLABS_API_KEY in the server environment.',
      { code: 'PROVIDER_NOT_CONFIGURED' }
    );
  }

  if (!character.voice?.providerVoiceId && !character.premadeVoiceId) {
    throw new AppError(
      400,
      'This character has no voice yet. Assign a cloned or premade voice before calling.',
      { code: 'VOICE_REQUIRED' }
    );
  }

  const agentId = await ensureAgent(character);

  const { background, memories, recent } = await buildContextParts(character, {
    userId,
    conversationId,
  });

  const dynamicVariables = {
    background_context: capString(background),
    memory_context: capString(formatMemories(memories), 5000),
    recent_context: capString(formatRecent(recent), 5000),
    character_name: character.name,
    user_name: '',
  };

  const conversationToken = await elevenlabs.getConversationToken(agentId);

  return { agentId, conversationToken, dynamicVariables };
}

export default { prepareRealtimeCall, ensureAgent };
