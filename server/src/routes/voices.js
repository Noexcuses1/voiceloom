import { Router } from 'express';
import { z } from 'zod';
import Voice from '../models/Voice.js';
import Character from '../models/Character.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { voiceAudioUpload } from '../middleware/upload.js';
import { voiceLimiter } from '../middleware/rateLimit.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';
import env from '../config/env.js';
import * as elevenlabs from '../services/voice/elevenlabs.js';

const router = Router();
router.use(authenticate);

async function probeAudio(buffer) {
  try {
    const { parseBuffer } = await import('music-metadata');
    const meta = await parseBuffer(buffer);
    return {
      durationSec: meta.format.duration || 0,
      sampleRate: meta.format.sampleRate || 0,
    };
  } catch {
    return { durationSec: 0, sampleRate: 0 };
  }
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const voices = await Voice.find({ owner: req.userId })
      .sort({ createdAt: -1 })
      .populate('character', 'name')
      .lean();
    res.json({ success: true, voices });
  })
);

// Premade/shared voices available from the ElevenLabs account (no cloning needed).
router.get(
  '/library',
  asyncHandler(async (req, res) => {
    const data = await elevenlabs.listVoices();
    const voices = (data?.voices || [])
      .filter((v) => v.voice_id && v.category !== 'cloned')
      .map((v) => ({
        id: v.voice_id,
        name: v.name || v.voice_id,
        category: v.category || 'premade',
        description: v.description || '',
        previewUrl: v.preview_url || '',
        labels: v.labels || {},
      }));

    res.json({ success: true, voices });
  })
);

// Synthesize a preview for any ElevenLabs voice id (library or cloned).
router.post(
  '/preview',
  validate({ body: z.object({ providerVoiceId: z.string().min(1), text: z.string().max(600).optional() }) }),
  asyncHandler(async (req, res) => {
    const { buffer, contentType } = await elevenlabs.textToSpeech(
      req.body.providerVoiceId,
      req.body?.text || 'Hello! This is a preview of my voice.'
    );
    res.set('Content-Type', contentType);
    res.set('Content-Length', buffer.length);
    res.set('Cache-Control', 'no-store');
    res.send(buffer);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid voice id');
    const voice = await Voice.findOne({ _id: req.params.id, owner: req.userId }).populate(
      'character',
      'name'
    );
    if (!voice) throw new AppError(404, 'Voice not found');
    res.json({ success: true, voice });
  })
);

router.post(
  '/',
  voiceLimiter,
  (req, res, next) => voiceAudioUpload(req, res, (err) => next(err)),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new AppError(400, 'No audio file provided');

    const { name = '', characterId = '', consentNote = '' } = req.body;
    const consentConfirmed = req.body.consentConfirmed === 'true' || req.body.consentConfirmed === true;

    if (!consentConfirmed) {
      throw new AppError(
        400,
        'You must confirm that you own this voice or have explicit permission to clone it.'
      );
    }

    const { durationSec, sampleRate } = await probeAudio(req.file.buffer);
    if (durationSec && durationSec < env.uploads.minAudioDurationSec) {
      throw new AppError(
        400,
        `Audio is too short (${Math.round(durationSec)}s). Please provide at least ${env.uploads.minAudioDurationSec} seconds of clear audio.`
      );
    }
    if (durationSec && durationSec > env.uploads.maxAudioDurationSec) {
      throw new AppError(
        400,
        `Audio is too long (${Math.round(durationSec)}s). Maximum is ${env.uploads.maxAudioDurationSec} seconds.`
      );
    }

    let character = null;
    if (characterId) {
      if (!isObjectId(characterId)) throw new AppError(400, 'Invalid character id');
      character = await Character.findOne({ _id: characterId, owner: req.userId });
      if (!character) throw new AppError(404, 'Character not found');
    }

    const providerVoiceId = await elevenlabs.cloneVoice({
      name: name || (character ? `${character.name} Voice` : 'New Voice'),
      audioBuffer: req.file.buffer,
      fileName: req.file.originalname,
      description: name,
      consentNote,
    });

    const voice = await Voice.create({
      owner: req.userId,
      character: character?._id || null,
      name: name || req.file.originalname,
      provider: 'elevenlabs',
      providerVoiceId,
      status: 'ready',
      consentConfirmed: true,
      consentNote,
      sourceFileName: req.file.originalname,
      sourceFormat: req.file.mimetype,
      sourceDurationSec: Math.round(durationSec),
      sourceSizeBytes: req.file.size,
      sourceSampleRate: sampleRate,
    });

    if (character) {
      await Voice.updateMany(
        { character: character._id, _id: { $ne: voice._id } },
        { $unset: { character: 1 } }
      );
      character.voice = voice._id;
      character.providerAgentId = '';
      character.agentPromptHash = '';
      await character.save();
    }

    res.status(201).json({ success: true, voice, character });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid voice id');
    const voice = await Voice.findOne({ _id: req.params.id, owner: req.userId });
    if (!voice) throw new AppError(404, 'Voice not found');

    if (voice.providerVoiceId) {
      elevenlabs.deleteVoice(voice.providerVoiceId).catch(() => {});
    }

    if (voice.character) {
      await Character.updateOne(
        { _id: voice.character, owner: req.userId },
        { $unset: { voice: 1 }, providerAgentId: '', agentPromptHash: '' }
      );
    }

    await Voice.deleteOne({ _id: voice._id });
    res.json({ success: true });
  })
);

router.post(
  '/:id/preview',
  validate({ body: z.object({ text: z.string().max(600).optional() }) }),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid voice id');
    const voice = await Voice.findOne({ _id: req.params.id, owner: req.userId });
    if (!voice) throw new AppError(404, 'Voice not found');
    if (!voice.providerVoiceId) throw new AppError(400, 'Voice has no provider identifier');

    const { buffer, contentType } = await elevenlabs.textToSpeech(
      voice.providerVoiceId,
      req.body?.text || voice.previewText
    );

    res.set('Content-Type', contentType);
    res.set('Content-Length', buffer.length);
    res.set('Cache-Control', 'no-store');
    res.send(buffer);
  })
);

export default router;
