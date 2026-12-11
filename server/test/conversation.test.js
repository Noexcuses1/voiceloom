import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCorePrompt } from '../src/services/ai/contextEngine.js';
import {
  buildAgentConfig,
  buildPromptConfig,
  buildTtsConfig,
  SUGGESTED_AUDIO_TAGS,
} from '../src/services/ai/index.js';

function makeCharacter(overrides = {}) {
  return {
    _id: { toString: () => 'abc123' },
    name: 'Grace',
    gender: 'female',
    relationship: 'Grandmother',
    description: 'Warm and wise grandmother with a love of baking.',
    relationshipWithUser: 'She has known you your whole life.',
    personalityInstructions: 'Kind, patient, a little mischievous, always encouraging.',
    communicationStyle: 'Warm and gentle, uses terms of endearment.',
    emotionalCharacteristics: 'Empathetic, nurturing, playful.',
    behaviourRules: 'Never be preachy.',
    greeting: 'Hello dear.',
    voice: { providerVoiceId: 'voice-1' },
    premadeVoiceId: '',
    ...overrides,
  };
}

test('buildCorePrompt keeps the character identity and personality', () => {
  const prompt = buildCorePrompt(makeCharacter());
  assert.match(prompt, /You are Grace\./);
  assert.match(prompt, /Kind, patient, a little mischievous/);
  assert.match(prompt, /Empathetic, nurturing, playful/);
  assert.match(prompt, /Warm and gentle/);
});

test('buildCorePrompt instructs short, conversational responses', () => {
  const prompt = buildCorePrompt(makeCharacter());
  assert.match(prompt, /one or two natural sentences/);
  assert.match(prompt, /5 to 35 words/);
});

test('buildCorePrompt discourages customer-service phrasing', () => {
  const prompt = buildCorePrompt(makeCharacter());
  assert.match(prompt, /How can I help you\?/);
  assert.match(prompt, /Never repeat the user\u2019s words back/);
  assert.match(prompt, /Do not reintroduce yourself/);
});

test('buildPromptConfig uses a hosted LLM and caps response length by default', () => {
  const cfg = buildPromptConfig('core', { llm: 'gpt-4o-mini', llmMaxTokens: 250 });
  assert.equal(cfg.llm, 'gpt-4o-mini');
  assert.equal(cfg.max_tokens, 250);
  assert.equal(cfg.custom_llm, undefined);
});

test('buildPromptConfig routes to a custom (DeepSeek) LLM via workspace secret', () => {
  const cfg = buildPromptConfig('core', {
    llm: 'gpt-4o-mini',
    llmMaxTokens: 250,
    llmCustomUrl: 'https://api.deepseek.com/v1/chat/completions',
    llmCustomModel: 'deepseek-chat',
    llmCustomApiKeySecretId: 'secret-123',
  });
  assert.equal(cfg.llm, 'custom-llm');
  assert.equal(cfg.custom_llm.url, 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(cfg.custom_llm.model_id, 'deepseek-chat');
  assert.equal(cfg.custom_llm.api_type, 'chat_completions');
  assert.deepEqual(cfg.custom_llm.api_key, { secret_id: 'secret-123' });
});

test('buildPromptConfig routes to a custom LLM via environment-variable label', () => {
  const cfg = buildPromptConfig('core', {
    llm: 'gpt-4o-mini',
    llmMaxTokens: 250,
    llmCustomUrl: 'https://api.deepseek.com/v1/chat/completions',
    llmCustomModel: 'deepseek-chat',
    llmCustomApiKeyEnvVarLabel: 'DEEPSEEK_KEY',
  });
  assert.deepEqual(cfg.custom_llm.api_key, { env_var_label: 'DEEPSEEK_KEY' });
});

test('buildTtsConfig enables expressive mode and audio tags for v3 models', () => {
  const tts = buildTtsConfig('eleven_v3_conversational', 'voice-1');
  assert.equal(tts.voice_id, 'voice-1');
  assert.equal(tts.expressive_mode, true);
  assert.ok(Array.isArray(tts.suggested_audio_tags));
  assert.ok(tts.suggested_audio_tags.length >= 8);
});

test('buildTtsConfig omits expressive mode for non-v3 models', () => {
  const tts = buildTtsConfig('eleven_turbo_v2_5', 'voice-1');
  assert.equal(tts.expressive_mode, undefined);
  assert.equal(tts.suggested_audio_tags, undefined);
});

test('audio tags are well-formed (short tag + description)', () => {
  for (const entry of SUGGESTED_AUDIO_TAGS) {
    assert.ok(entry.tag && entry.tag.trim().length <= 20);
    assert.ok(entry.description && entry.description.trim().length > 0);
  }
});

test('buildAgentConfig produces a valid conversation_config shape', () => {
  const cfg = buildAgentConfig(makeCharacter(), 'core prompt');
  assert.equal(cfg.conversation_config.agent.prompt.prompt, 'core prompt');
  assert.equal(cfg.conversation_config.agent.first_message, 'Hello dear.');
  assert.equal(cfg.conversation_config.tts.voice_id, 'voice-1');
  assert.equal(cfg.conversation_config.turn.speculative_turn, true);
  assert.ok(cfg.conversation_config.conversation.client_events.includes('interruption'));
  assert.equal(cfg.platform_settings.privacy.record_voice, false);
});
