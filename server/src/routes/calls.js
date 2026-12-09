import { Router } from 'express';
import { z } from 'zod';
import CallSession from '../models/CallSession.js';
import Conversation from '../models/Conversation.js';
import Message from '../models/Message.js';
import Character from '../models/Character.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';
import aiService from '../services/ai/index.js';
import memoryEngine from '../services/ai/memoryEngine.js';

const router = Router();
router.use(authenticate);

const transcriptEntrySchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  timestamp: z.string().optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { owner: req.userId };
    if (req.query.characterId && isObjectId(req.query.characterId)) {
      filter.character = req.query.characterId;
    }

    const calls = await CallSession.find(filter)
      .sort({ startedAt: -1 })
      .limit(200)
      .populate('character', 'name avatarUrl avatarColor')
      .lean();

    res.json({ success: true, calls });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid call id');
    const call = await CallSession.findOne({ _id: req.params.id, owner: req.userId })
      .populate('character', 'name avatarUrl avatarColor')
      .lean();
    if (!call) throw new AppError(404, 'Call not found');
    res.json({ success: true, call });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid call id');
    const call = await CallSession.findOne({ _id: req.params.id, owner: req.userId });
    if (!call) throw new AppError(404, 'Call not found');
    await CallSession.deleteOne({ _id: call._id });
    res.json({ success: true });
  })
);

router.post(
  '/start',
  validate({ body: z.object({ characterId: z.string().min(1) }) }),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.body.characterId)) throw new AppError(400, 'Invalid character id');
    const character = await Character.findOne({ _id: req.body.characterId, owner: req.userId });
    if (!character) throw new AppError(404, 'Character not found');
    if (character.isArchived) throw new AppError(400, 'Cannot call an archived character');

    await character.populate('voice');

    const conversation = await Conversation.create({
      owner: req.userId,
      character: character._id,
      title: `Call with ${character.name}`,
      status: 'active',
    });

    const callSession = await CallSession.create({
      owner: req.userId,
      character: character._id,
      conversation: conversation._id,
      status: 'in-progress',
      provider: 'elevenlabs',
    });

    try {
      const { agentId, conversationToken, dynamicVariables } = await aiService.prepareRealtimeCall(
        character,
        { userId: req.userId, conversationId: conversation._id }
      );

      callSession.providerAgentId = agentId;
      await callSession.save();

      res.json({
        success: true,
        callSessionId: callSession._id.toString(),
        conversationId: conversation._id.toString(),
        agentId,
        conversationToken,
        dynamicVariables,
        character: {
          id: character._id.toString(),
          name: character.name,
          avatarUrl: character.avatarUrl,
          avatarColor: character.avatarColor,
          greeting: character.greeting,
        },
      });
    } catch (err) {
      callSession.status = 'failed';
      callSession.error = err.message;
      callSession.endedAt = new Date();
      await callSession.save();

      conversation.status = 'ended';
      conversation.endedAt = new Date();
      await conversation.save();

      throw err;
    }
  })
);

router.post(
  '/:id/end',
  validate({
    body: z.object({
      transcript: z.array(transcriptEntrySchema).optional().default([]),
      durationSeconds: z.number().min(0).optional(),
      status: z.enum(['completed', 'aborted']).optional().default('completed'),
      providerConversationId: z.string().optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid call id');
    const call = await CallSession.findOne({ _id: req.params.id, owner: req.userId });
    if (!call) throw new AppError(404, 'Call not found');

    const { transcript = [], durationSeconds, status, providerConversationId } = req.body;

    if (providerConversationId) call.providerConversationId = providerConversationId;
    if (typeof durationSeconds === 'number') call.durationSeconds = Math.round(durationSeconds);
    call.status = status === 'aborted' ? 'aborted' : 'completed';
    call.endedAt = new Date();
    call.transcript = transcript.map((t) => ({
      role: t.role,
      content: t.content,
      timestamp: t.timestamp ? new Date(t.timestamp) : new Date(),
    }));
    await call.save();

    const conversation = await Conversation.findOne({ _id: call.conversation, owner: req.userId });
    if (conversation) {
      conversation.status = 'ended';
      conversation.endedAt = new Date();
      if (providerConversationId) conversation.providerConversationId = providerConversationId;

      if (transcript.length) {
        const messages = transcript.map((t) => ({
          owner: req.userId,
          character: call.character,
          conversation: conversation._id,
          role: t.role,
          content: t.content,
          timestamp: t.timestamp ? new Date(t.timestamp) : new Date(),
        }));
        await Message.insertMany(messages);
        conversation.messageCount = (conversation.messageCount || 0) + messages.length;

        const firstUser = transcript.find((t) => t.role === 'user' && t.content.trim());
        if (firstUser) {
          conversation.title = firstUser.content.trim().slice(0, 60);
        }
      }
      await conversation.save();

      if (transcript.length && call.character) {
        const character = await Character.findOne({ _id: call.character, owner: req.userId });
        if (character && character.memoryConfig?.enabled !== false) {
          memoryEngine
            .extractMemories(character, req.userId, transcript, { conversationId: conversation._id })
            .catch(() => {});
        }
      }
    }

    res.json({ success: true, call });
  })
);

router.post(
  '/:id/abort',
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.params.id)) throw new AppError(400, 'Invalid call id');
    const call = await CallSession.findOne({ _id: req.params.id, owner: req.userId });
    if (!call) throw new AppError(404, 'Call not found');

    call.status = 'aborted';
    call.endedAt = new Date();
    await call.save();

    await Conversation.updateOne(
      { _id: call.conversation, owner: req.userId },
      { status: 'ended', endedAt: new Date() }
    );

    res.json({ success: true, call });
  })
);

export default router;
