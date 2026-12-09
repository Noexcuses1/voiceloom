import { Router } from 'express';
import Character from '../models/Character.js';
import CallSession from '../models/CallSession.js';
import Conversation from '../models/Conversation.js';
import Voice from '../models/Voice.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const owner = req.userId;

    const [totalCharacters, totalCalls, totalConversations, totalMemories, totalVoices, favorites, recentCalls, recentCharacters] =
      await Promise.all([
        Character.countDocuments({ owner, isArchived: false }),
        CallSession.countDocuments({ owner }),
        Conversation.countDocuments({ owner }),
        (await import('../models/Memory.js')).default.countDocuments({ owner }),
        Voice.countDocuments({ owner }),
        Character.find({ owner, isArchived: false, isFavorite: true }).sort({ updatedAt: -1 }).limit(8).lean(),
        CallSession.find({ owner }).sort({ startedAt: -1 }).limit(5).populate('character', 'name avatarUrl avatarColor').lean(),
        Character.find({ owner, isArchived: false }).sort({ updatedAt: -1 }).limit(8).lean(),
      ]);

    res.json({
      success: true,
      stats: {
        totalCharacters,
        totalCalls,
        totalConversations,
        totalMemories,
        totalVoices,
      },
      favorites,
      recentCalls,
      recentCharacters,
    });
  })
);

export default router;
