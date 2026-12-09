import { Router } from 'express';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import { authenticate } from '../middleware/auth.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { owner: req.userId };
    if (req.query.characterId && isObjectId(req.query.characterId)) {
      filter.character = req.query.characterId;
    }

    const conversations = await Conversation.find(filter)
      .sort({ startedAt: -1 })
      .limit(200)
      .populate('character', 'name avatarUrl avatarColor')
      .lean();

    res.json({ success: true, conversations });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid conversation id');
    const conversation = await Conversation.findOne({ _id: req.params.id, owner: req.userId })
      .populate('character', 'name avatarUrl avatarColor')
      .lean();
    if (!conversation) throw new AppError(404, 'Conversation not found');

    const messages = await Message.find({ conversation: conversation._id, owner: req.userId })
      .sort({ timestamp: 1 })
      .lean();

    res.json({ success: true, conversation, messages });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid conversation id');
    const conversation = await Conversation.findOne({ _id: req.params.id, owner: req.userId });
    if (!conversation) throw new AppError(404, 'Conversation not found');

    await Message.deleteMany({ conversation: conversation._id, owner: req.userId });
    await Conversation.deleteOne({ _id: conversation._id });

    res.json({ success: true });
  })
);

export default router;
