import 'dotenv/config';

const toBool = (v, dflt = false) => {
  if (v === undefined || v === null || v === '') return dflt;
  return ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase());
};

// ElevenLabs `conversation_config.turn.turn_timeout` accepts -1 (no timeout) or
// an integer between 1 and 300 seconds. Anything else is rejected by the API,
// so coerce invalid/out-of-range values back to a safe default of 120s.
const DEFAULT_TURN_TIMEOUT_SEC = 120;

function parseTurnTimeout(raw) {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_TURN_TIMEOUT_SEC;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_TURN_TIMEOUT_SEC;
  if (n === -1) return -1;
  if (!Number.isInteger(n) || n < 1 || n > 300) return DEFAULT_TURN_TIMEOUT_SEC;
  return n;
}

const DEFAULT_LLM_MAX_TOKENS = 250;

function parseMaxTokens(raw) {
  if (raw === undefined || raw === null || raw === '') return DEFAULT_LLM_MAX_TOKENS;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_LLM_MAX_TOKENS;
  return n;
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: parseInt(process.env.PORT, 10) || 4000,

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/voiceloom_dev',

  jwtSecret: process.env.JWT_SECRET || 'dev-insecure-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // Optional: absolute path to the built client (defaults to ../client/dist).
  clientDistPath: process.env.CLIENT_DIST_PATH || '',

  clientOrigins: (process.env.CLIENT_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY || '',
    apiBase: (process.env.ELEVENLABS_API_BASE || 'https://api.elevenlabs.io').replace(/\/$/, ''),
    ttsModel: process.env.ELEVENLABS_TTS_MODEL || 'eleven_v3_conversational',
    // Model used for the plain /text-to-speech endpoint (voice previews and
    // group-conversation speech). eleven_turbo_v2_5 is low-latency and expressive.
    ttsSynthesisModel: process.env.ELEVENLABS_TTS_SYNTHESIS_MODEL || 'eleven_turbo_v2_5',
    llm: process.env.ELEVENLABS_LLM || 'gpt-4o-mini',
    // Hard ceiling on the number of tokens the conversational LLM may predict,
    // preventing paragraph-length spoken responses. Set to -1 or 0 to disable
    // the cap (ElevenLabs treats non-positive values as "no limit").
    llmMaxTokens: parseMaxTokens(process.env.ELEVENLABS_LLM_MAX_TOKENS),
    // Optional: route the character's brain through a custom (BYO) LLM instead
    // of a hosted ElevenLabs model. Point `url` at an OpenAI-compatible
    // chat/completions endpoint (e.g. DeepSeek) and reference the API key via an
    // ElevenLabs workspace secret id or environment-variable label. The key is
    // never placed in the agent config or frontend code.
    llmCustomUrl: process.env.ELEVENLABS_LLM_CUSTOM_URL || '',
    llmCustomModel: process.env.ELEVENLABS_LLM_CUSTOM_MODEL || 'deepseek-chat',
    llmCustomApiKeySecretId: process.env.ELEVENLABS_LLM_CUSTOM_API_KEY_SECRET_ID || '',
    llmCustomApiKeyEnvVarLabel: process.env.ELEVENLABS_LLM_CUSTOM_API_KEY_ENV_VAR_LABEL || '',
    // Seconds before the agent re-engages a silent user. Valid: -1 or 1..300.
    turnTimeoutSec: parseTurnTimeout(process.env.ELEVENLABS_TURN_TIMEOUT_SEC),
  },

  deepseek: {
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    apiBase: (process.env.DEEPSEEK_API_BASE || 'https://api.deepseek.com').replace(/\/$/, ''),
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },

  uploads: {
    maxAvatarBytes: 2 * 1024 * 1024, // 2 MB (stored inline in MongoDB when no Cloudinary)
    maxAudioBytes: 25 * 1024 * 1024, // 25 MB
    maxAudioDurationSec: 300, // 5 minutes
    minAudioDurationSec: 15, // 15 seconds (ElevenLabs clone requirement)
  },

  context: {
    maxCorePromptChars: 12000, // hard cap on the full system prompt
    maxRetrievedBackgroundChars: 6000, // background chunks injected via retrieval
    maxRecentMessages: 12,
    maxMemories: 8,
  },

  group: {
    maxTurns: 4, // max character replies per user message in a group conversation
    maxReplyChars: 500, // cap on a single generated character reply
    maxTranscriptMessages: 40, // how much shared history the orchestrator sees
  },
};

env.cloudinary.configured = Boolean(
  env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret
);
env.elevenlabs.configured = Boolean(env.elevenlabs.apiKey);
env.deepseek.configured = Boolean(env.deepseek.apiKey);

export default env;
