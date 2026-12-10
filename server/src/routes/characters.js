import { Router } from 'express';
import { z } from 'zod';
import Character from '../models/Character.js';
import Voice from '../models/Voice.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { avatarUpload } from '../middleware/upload.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';
import { storeImage, deleteStoredImage } from '../services/storage.js';

const router = Router();
router.use(authenticate);

const MAX_PERSONALITY_WORDS = 20000;

const stringField = (max) => z.string().trim().max(max);

const characterCreateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60),
  tagline: stringField(160).optional().default(''),
  description: stringField(1000).optional().default(''),
  category: stringField(40).optional().default(''),
  gender: stringField(30).optional().default(''),
  relationship: stringField(60).optional().default(''),
  avatarColor: stringField(30).optional().default(''),
  personalityInstructions: z.string().optional().default(''),
  backgroundInformation: z.string().optional().default(''),
  behaviourRules: z.string().optional().default(''),
  communicationStyle: z.string().optional().default(''),
  emotionalCharacteristics: z.string().optional().default(''),
  relationshipWithUser: z.string().optional().default(''),
  greeting: stringField(600).optional().default(''),
  isFavorite: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  inFamily: z.boolean().optional(),
  memoryConfig: z
    .object({ enabled: z.boolean(), maxMemories: z.number().int().min(1).max(1000) })
    .optional(),
});

const characterUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(60).optional(),
  tagline: stringField(160).optional(),
  description: stringField(1000).optional(),
  category: stringField(40).optional(),
  gender: stringField(30).optional(),
  relationship: stringField(60).optional(),
  avatarColor: stringField(30).optional(),
  personalityInstructions: z.string().optional(),
  backgroundInformation: z.string().optional(),
  behaviourRules: z.string().optional(),
  communicationStyle: z.string().optional(),
  emotionalCharacteristics: z.string().optional(),
  relationshipWithUser: z.string().optional(),
  greeting: stringField(600).optional(),
  isFavorite: z.boolean().optional(),
  isArchived: z.boolean().optional(),
  inFamily: z.boolean().optional(),
  memoryConfig: z
    .object({ enabled: z.boolean(), maxMemories: z.number().int().min(1).max(1000) })
    .optional(),
});

const wordCount = (text) => (text && text.trim() ? text.trim().split(/\s+/).length : 0);

const WORD_LIMIT_FIELDS = [
  'personalityInstructions',
  'backgroundInformation',
  'behaviourRules',
  'communicationStyle',
  'emotionalCharacteristics',
  'relationshipWithUser',
  'description',
  'greeting',
];

function assertWithinWordLimit(data) {
  const total = WORD_LIMIT_FIELDS.reduce((sum, k) => sum + wordCount(data[k]), 0);

  if (total > MAX_PERSONALITY_WORDS) {
    throw new AppError(
      400,
      `Personality information exceeds the ${MAX_PERSONALITY_WORDS.toLocaleString()}-word limit (currently ${total.toLocaleString()} words).`
    );
  }
  return total;
}

async function loadOwnedCharacter(req, characterId) {
  if (!isObjectId(characterId)) throw new AppError(400, 'Invalid character id');
  const character = await Character.findOne({ _id: characterId, owner: req.userId });
  if (!character) throw new AppError(404, 'Character not found');
  return character;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { owner: req.userId };
    if (req.query.archived === 'true') filter.isArchived = true;
    else if (req.query.archived === 'false') filter.isArchived = false;
    if (req.query.family === 'true') filter.inFamily = true;

    const characters = await Character.find(filter)
      .sort({ isFavorite: -1, updatedAt: -1 })
      .populate('voice')
      .lean();

    res.json({ success: true, characters });
  })
);

router.post(
  '/',
  validate({ body: characterCreateSchema }),
  asyncHandler(async (req, res) => {
    assertWithinWordLimit(req.body);
    const character = await Character.create({ ...req.body, owner: req.userId });
    res.status(201).json({ success: true, character });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    await character.populate('voice');
    res.json({ success: true, character });
  })
);

router.put(
  '/:id',
  validate({ body: characterUpdateSchema }),
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);

    // Only apply fields that were actually provided (partial update).
    const updates = {};
    for (const [k, v] of Object.entries(req.body)) {
      if (v !== undefined) updates[k] = v;
    }

    const merged = { ...character.toObject(), ...updates };
    assertWithinWordLimit(merged);

    Object.assign(character, updates);

    // If core personality changed, force agent regeneration on next call.
    const CORE_FIELDS = [
      'name',
      'description',
      'gender',
      'relationship',
      'relationshipWithUser',
      'personalityInstructions',
      'communicationStyle',
      'emotionalCharacteristics',
      'behaviourRules',
    ];
    if (CORE_FIELDS.some((k) => k in updates)) {
      character.providerAgentId = '';
      character.agentPromptHash = '';
    }

    await character.save();
    await character.populate('voice');
    res.json({ success: true, character });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);

    if (character.avatarUrl) await deleteStoredImage(character.avatarUrl);
    if (character.providerAgentId) {
      const { deleteAgent } = await import('../services/voice/elevenlabs.js');
      deleteAgent(character.providerAgentId).catch(() => {});
    }

    await Character.deleteOne({ _id: character._id });
    await Voice.updateMany({ character: character._id }, { $unset: { character: 1 } });

    res.json({ success: true });
  })
);

router.post(
  '/:id/duplicate',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    const copy = new Character({
      owner: req.userId,
      name: `${character.name} (Copy)`,
      tagline: character.tagline,
      description: character.description,
      category: character.category,
      gender: character.gender,
      relationship: character.relationship,
      avatarUrl: character.avatarUrl,
      avatarColor: character.avatarColor,
      personalityInstructions: character.personalityInstructions,
      backgroundInformation: character.backgroundInformation,
      behaviourRules: character.behaviourRules,
      communicationStyle: character.communicationStyle,
      emotionalCharacteristics: character.emotionalCharacteristics,
      relationshipWithUser: character.relationshipWithUser,
      greeting: character.greeting,
      voice: null, // voices are character-scoped; a copy starts with no voice
      memoryConfig: character.memoryConfig,
      isFavorite: false,
      isArchived: false,
      inFamily: character.inFamily,
    });
    await copy.save();
    res.status(201).json({ success: true, character: copy });
  })
);

router.post(
  '/:id/archive',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    character.isArchived = !character.isArchived;
    await character.save();
    res.json({ success: true, character });
  })
);

router.post(
  '/:id/favorite',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    character.isFavorite = !character.isFavorite;
    await character.save();
    res.json({ success: true, character });
  })
);

router.post(
  '/:id/avatar',
  (req, res, next) => avatarUpload(req, res, (err) => next(err)),
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    if (!req.file) throw new AppError(400, 'No image provided');

    const url = await storeImage(req.file.buffer, { folder: 'avatars' });
    if (character.avatarUrl) await deleteStoredImage(character.avatarUrl);
    character.avatarUrl = url;
    await character.save();

    res.json({ success: true, avatarUrl: url });
  })
);

router.put(
  '/:id/voice',
  validate({ body: z.object({ voiceId: z.string().min(1) }) }),
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);

    const voice = await Voice.findOne({ _id: req.body.voiceId, owner: req.userId });
    if (!voice) throw new AppError(404, 'Voice not found');
    if (voice.status !== 'ready') {
      throw new AppError(400, 'Voice is not ready yet');
    }

    await Voice.updateMany({ character: character._id }, { $unset: { character: 1 } });
    voice.character = character._id;
    await voice.save();

    character.voice = voice._id;
    character.premadeVoiceId = '';
    character.premadeVoiceName = '';
    character.providerAgentId = '';
    character.agentPromptHash = '';
    await character.save();
    await character.populate('voice');

    res.json({ success: true, character, voice });
  })
);

router.put(
  '/:id/premade-voice',
  validate({
    body: z.object({
      providerVoiceId: z.string().min(1),
      name: z.string().trim().max(120).optional().default(''),
    }),
  }),
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);

    await Voice.updateMany({ character: character._id }, { $unset: { character: 1 } });

    character.voice = null;
    character.premadeVoiceId = req.body.providerVoiceId;
    character.premadeVoiceName = req.body.name || '';
    character.providerAgentId = '';
    character.agentPromptHash = '';
    await character.save();
    await character.populate('voice');

    res.json({ success: true, character });
  })
);

router.delete(
  '/:id/premade-voice',
  asyncHandler(async (req, res) => {
    const character = await loadOwnedCharacter(req, req.params.id);
    character.premadeVoiceId = '';
    character.premadeVoiceName = '';
    character.providerAgentId = '';
    character.agentPromptHash = '';
    await character.save();
    await character.populate('voice');
    res.json({ success: true, character });
  })
);

export default router;
