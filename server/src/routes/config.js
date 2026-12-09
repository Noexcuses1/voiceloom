import { Router } from 'express';
import env from '../config/env.js';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    providers: {
      elevenlabs: env.elevenlabs.configured,
      deepseek: env.deepseek.configured,
      cloudinary: env.cloudinary.configured,
    },
    limits: {
      maxPersonalityWords: 20000,
      maxAudioSeconds: env.uploads.maxAudioDurationSec,
      minAudioSeconds: env.uploads.minAudioDurationSec,
      maxAudioBytes: env.uploads.maxAudioBytes,
    },
  });
});

export default router;
