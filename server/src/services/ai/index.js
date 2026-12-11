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
 * Emotion tags offered to the ElevenLabs conversational TTS model when
 * `expressive_mode` is enabled. These map the character's emotional intent onto
 * spoken delivery (elevated pitch, warmth, concern, etc.) without being injected
 * into every sentence — the model chooses when a tag genuinely fits.
 */
export const SUGGESTED_AUDIO_TAGS = [
  { tag: 'happy', description: 'cheerful, positive, or celebrating' },
  { tag: 'excited', description: 'enthusiastic or reacting to good news' },
  { tag: 'curious', description: 'interested or asking a question' },
  { tag: 'concerned', description: 'worried or checking in on the user' },
  { tag: 'empathetic', description: 'comforting or validating the user' },
  { tag: 'sad', description: 'sharing sadness or bad news' },
  { tag: 'surprised', description: 'reacting to unexpected news' },
  { tag: 'playful', description: 'joking or light-hearted' },
  { tag: 'frustrated', description: 'sharing a relatable frustration' },
  { tag: 'affectionate', description: 'showing warmth to someone close' },
];

/**
 * Build the conversational TTS configuration. Expressive mode (audio tags) is
 * only supported by the ElevenLabs v3 family, so it is enabled conditionally.
 */
export function buildTtsConfig(ttsModel, voiceId) {
  const tts = {
    model_id: ttsModel,
    agent_output_audio_format: 'pcm_24000',
    stability: 0.5,
    similarity_boost: 0.75,
  };

  // Prefer the character's cloned voice, then a premade/shared voice. Omit the
  // field entirely (ElevenLabs default voice) only when the character has none.
  if (voiceId) tts.voice_id = voiceId;

  if (/eleven_v3/.test(ttsModel)) {
    tts.expressive_mode = true;
    tts.suggested_audio_tags = SUGGESTED_AUDIO_TAGS;
  }

  return tts;
}

/**
 * Build the agent's LLM prompt config. When `llmCustomUrl` is configured the
 * character's brain is routed through ElevenLabs' custom-LLM support (pointed at
 * DeepSeek's OpenAI-compatible endpoint); otherwise a hosted ElevenLabs model is
 * used. `max_tokens` is a hard ceiling that prevents paragraph-length responses.
 */
export function buildPromptConfig(corePrompt, llmEnv) {
  const prompt = {
    prompt: corePrompt,
    llm: llmEnv.llm,
    temperature: 0.75,
    max_tokens: llmEnv.llmMaxTokens,
  };

  if (llmEnv.llmCustomUrl) {
    prompt.llm = 'custom-llm';
    prompt.custom_llm = {
      url: llmEnv.llmCustomUrl,
      model_id: llmEnv.llmCustomModel || 'deepseek-chat',
      api_type: 'chat_completions',
    };
    if (llmEnv.llmCustomApiKeySecretId) {
      prompt.custom_llm.api_key = { secret_id: llmEnv.llmCustomApiKeySecretId };
    } else if (llmEnv.llmCustomApiKeyEnvVarLabel) {
      prompt.custom_llm.api_key = { env_var_label: llmEnv.llmCustomApiKeyEnvVarLabel };
    }
  }

  return prompt;
}

/**
 * Build the agent config payload for ElevenLabs conversational AI.
 */
export function buildAgentConfig(character, corePrompt) {
  const voiceId = character.voice?.providerVoiceId || character.premadeVoiceId || '';

  return {
    name: `${character.name} — AI Character Platform (${character._id.toString()})`,
    conversation_config: {
      agent: {
        prompt: buildPromptConfig(corePrompt, env.elevenlabs),
        first_message: character.greeting || '',
        language: 'en',
      },
      asr: {
        provider: 'elevenlabs',
        user_input_audio_format: 'pcm_16000',
      },
      tts: buildTtsConfig(env.elevenlabs.ttsModel, voiceId),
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

  const agentConfig = buildAgentConfig(character, corePrompt);
  // Hash the full agent config (prompt, LLM, TTS, turn, voice) so that any
  // behaviour change — not just the prompt text — triggers agent regeneration.
  const hash = hashPrompt(JSON.stringify(agentConfig));

  if (character.providerAgentId && character.agentPromptHash === hash) {
    return character.providerAgentId;
  }

  const agentId = await elevenlabs.createAgent(agentConfig);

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
