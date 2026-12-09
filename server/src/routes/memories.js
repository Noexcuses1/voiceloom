import { Router } from 'express';
import { z } from 'zod';
import Memory from '../models/Memory.js';
import Character from '../models/Character.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

const memorySchema = z.object({
  characterId: z.string().min(1),
  content: z.string().trim().min(1, 'Content is required').max(4000),
  type: z.enum(['fact', 'preference', 'event', 'summary', 'custom']).optional().default('custom'),
  importance: z.number().min(0).max(1).optional().default(0.5),
});

async function ownedCharacter(req, characterId) {
  if (!isObjectId(characterId)) throw new AppError(400, 'Invalid character id');
  const character = await Character.findOne({ _id: characterId, owner: req.userId });
  if (!character) throw new AppError(404, 'Character not found');
  return character;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { owner: req.userId };
    if (req.query.characterId) {
      if (!isObjectId(req.query.characterId)) throw new AppError(400, 'Invalid character id');
      filter.character = req.query.characterId;
    }

    const memories = await Memory.find(filter)
      .sort({ createdAt: -1 })
      .populate('character', 'name avatarUrl avatarColor')
      .lean();

    res.json({ success: true, memories });
  })
);

router.post(
  '/',
  validate({ body: memorySchema }),
  asyncHandler(async (req, res) => {
    await ownedCharacter(req, req.body.characterId);
    const memory = await Memory.create({
      owner: req.userId,
      character: req.body.characterId,
      content: req.body.content,
      type: req.body.type,
      importance: req.body.importance,
      source: 'manual',
    });
    res.status(201).json({ success: true, memory });
  })
);

router.put(
  '/:id',
  validate({
    body: memorySchema.partial().refine((d) => d.content !== undefined || d.type !== undefined || d.importance !== undefined, {
      message: 'Nothing to update',
    }),
  }),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid memory id');
    const memory = await Memory.findOne({ _id: req.params.id, owner: req.userId });
    if (!memory) throw new AppError(404, 'Memory not found');

    if (req.body.content !== undefined) memory.content = req.body.content;
    if (req.body.type !== undefined) memory.type = req.body.type;
    if (req.body.importance !== undefined) memory.importance = req.body.importance;

    await memory.save();
    res.json({ success: true, memory });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid memory id');
    const memory = await Memory.findOne({ _id: req.params.id, owner: req.userId });
    if (!memory) throw new AppError(404, 'Memory not found');
    await Memory.deleteOne({ _id: memory._id });
    res.json({ success: true });
  })
);

export default router;
