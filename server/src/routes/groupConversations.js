import { Router } from 'express';
import { z } from 'zod';
import Group from '../models/Group.js';
import Character from '../models/Character.js';
import GroupConversation from '../models/GroupConversation.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';
import { orchestrateRound } from '../services/ai/groupEngine.js';

const router = Router();
router.use(authenticate);

async function loadOwnedConversation(req, conversationId) {
  if (!isObjectId(conversationId)) throw new AppError(400, 'Invalid conversation id');
  const conversation = await GroupConversation.findOne({
    _id: conversationId,
    owner: req.userId,
  }).populate('group', 'name');
  if (!conversation) throw new AppError(404, 'Conversation not found');
  return conversation;
}

function serializeMessages(messages) {
  return messages.map((m) => ({
    speaker: m.speaker,
    characterId: m.character ? m.character.toString() : null,
    characterName: m.characterName,
    content: m.content,
    audioDataUri: m.audioDataUri,
    timestamp: m.timestamp,
  }));
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = { owner: req.userId };
    if (req.query.groupId && isObjectId(req.query.groupId)) filter.group = req.query.groupId;

    const conversations = await GroupConversation.find(filter)
      .sort({ startedAt: -1 })
      .limit(100)
      .populate('group', 'name avatarColor')
      .lean();

    const payload = conversations.map((c) => ({
      id: c._id.toString(),
      group: c.group,
      title: c.title,
      status: c.status,
      startedAt: c.startedAt,
      endedAt: c.endedAt,
      participantCount: c.participants.length,
      messageCount: c.messages.length,
    }));

    res.json({ success: true, conversations: payload });
  })
);

router.post(
  '/',
  validate({
    body: z.object({
      groupId: z.string().min(1),
      characterIds: z.array(z.string()).optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    if (!isObjectId(req.body.groupId)) throw new AppError(400, 'Invalid group id');
    const group = await Group.findOne({ _id: req.body.groupId, owner: req.userId });
    if (!group) throw new AppError(404, 'Group not found');

    let participants = group.members.map((m) => m.toString());
    if (Array.isArray(req.body.characterIds) && req.body.characterIds.length) {
      const allowed = new Set(participants);
      participants = req.body.characterIds.filter((id) => allowed.has(id));
    }

    if (!participants.length) {
      throw new AppError(400, 'This group has no characters to talk to yet.');
    }

    const conversation = await GroupConversation.create({
      owner: req.userId,
      group: group._id,
      participants,
      title: `${group.name} · group chat`,
      status: 'active',
    });

    res.status(201).json({ success: true, conversation });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const conversation = await loadOwnedConversation(req, req.params.id);

    const participants = await Character.find({
      _id: { $in: conversation.participants },
      owner: req.userId,
    })
      .populate('voice')
      .lean();

    res.json({
      success: true,
      conversation: {
        id: conversation._id.toString(),
        group: conversation.group,
        title: conversation.title,
        status: conversation.status,
        startedAt: conversation.startedAt,
        endedAt: conversation.endedAt,
        messages: serializeMessages(conversation.messages),
      },
      participants,
    });
  })
);

router.post(
  '/:id/message',
  validate({
    body: z.object({
      text: z.string().trim().min(1, 'Message is required').max(2000),
      addressedCharacterId: z.string().optional(),
    }),
  }),
  asyncHandler(async (req, res) => {
    const conversation = await loadOwnedConversation(req, req.params.id);
    if (conversation.status !== 'active') {
      throw new AppError(400, 'This conversation has ended.');
    }

    let addressedCharacterId = null;
    if (req.body.addressedCharacterId) {
      if (!isObjectId(req.body.addressedCharacterId)) throw new AppError(400, 'Invalid character id');
      addressedCharacterId = req.body.addressedCharacterId;
    }

    const characters = await Character.find({
      _id: { $in: conversation.participants },
      owner: req.userId,
      isArchived: false,
    }).populate('voice');

    if (!characters.length) throw new AppError(400, 'No active participants in this conversation.');

    // Append and persist the user message first so it is never lost if the
    // orchestration step later fails (e.g. provider unavailable).
    conversation.messages.push({
      speaker: 'user',
      character: null,
      characterName: 'User',
      content: req.body.text,
      timestamp: new Date(),
    });
    await conversation.save();

    const newMessages = await orchestrateRound({
      characters,
      messages: conversation.messages,
      addressedCharacterId,
    });

    for (const m of newMessages) conversation.messages.push(m);

    if (conversation.messages.length > 1000) {
      conversation.messages = conversation.messages.slice(-1000);
    }

    await conversation.save();

    res.json({ success: true, messages: serializeMessages(newMessages) });
  })
);

router.post(
  '/:id/end',
  asyncHandler(async (req, res) => {
    const conversation = await loadOwnedConversation(req, req.params.id);
    conversation.status = 'ended';
    conversation.endedAt = new Date();
    await conversation.save();
    res.json({ success: true, conversation });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const conversation = await loadOwnedConversation(req, req.params.id);
    await GroupConversation.deleteOne({ _id: conversation._id });
    res.json({ success: true });
  })
);

export default router;
