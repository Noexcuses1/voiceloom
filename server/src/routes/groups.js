import { Router } from 'express';
import { z } from 'zod';
import Group from '../models/Group.js';
import Character from '../models/Character.js';
import GroupConversation from '../models/GroupConversation.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler, AppError, isObjectId } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

const stringField = (max) => z.string().trim().max(max);

const groupCreateSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(60),
  description: stringField(200).optional().default(''),
  avatarColor: stringField(30).optional().default(''),
  members: z.array(z.string()).optional().default([]),
});

const groupUpdateSchema = z.object({
  name: z.string().trim().min(1, 'Group name is required').max(60).optional(),
  description: stringField(200).optional(),
  avatarColor: stringField(30).optional(),
});

const MEMBER_POPULATE = 'name avatarUrl avatarColor gender relationship tagline voice';

async function loadOwnedGroup(req, groupId) {
  if (!isObjectId(groupId)) throw new AppError(400, 'Invalid group id');
  const group = await Group.findOne({ _id: groupId, owner: req.userId });
  if (!group) throw new AppError(404, 'Group not found');
  return group;
}

async function ownedCharacters(req, ids) {
  const unique = [...new Set(ids.filter(isObjectId))];
  if (!unique.length) return [];
  const found = await Character.find({ _id: { $in: unique }, owner: req.userId }).lean();
  return found;
}

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const groups = await Group.find({ owner: req.userId })
      .sort({ updatedAt: -1 })
      .populate('members', MEMBER_POPULATE)
      .lean();

    const payload = groups.map((g) => ({
      ...g,
      id: g._id.toString(),
      _id: undefined,
      memberCount: g.members.length,
    }));

    res.json({ success: true, groups: payload });
  })
);

router.post(
  '/',
  validate({ body: groupCreateSchema }),
  asyncHandler(async (req, res) => {
    const { members = [] } = req.body;
    const validMembers = (await ownedCharacters(req, members)).map((c) => c._id.toString());

    const group = await Group.create({
      owner: req.userId,
      name: req.body.name,
      description: req.body.description,
      avatarColor: req.body.avatarColor,
      members: validMembers,
    });

    await group.populate('members', MEMBER_POPULATE);
    res.status(201).json({ success: true, group });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    await group.populate('members', MEMBER_POPULATE);
    res.json({ success: true, group });
  })
);

router.put(
  '/:id',
  validate({ body: groupUpdateSchema }),
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    if (req.body.name !== undefined) group.name = req.body.name;
    if (req.body.description !== undefined) group.description = req.body.description;
    if (req.body.avatarColor !== undefined) group.avatarColor = req.body.avatarColor;
    await group.save();
    await group.populate('members', MEMBER_POPULATE);
    res.json({ success: true, group });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    // Deleting a group never deletes the underlying characters.
    await GroupConversation.deleteMany({ group: group._id, owner: req.userId });
    await Group.deleteOne({ _id: group._id });
    res.json({ success: true });
  })
);

router.post(
  '/:id/members',
  validate({ body: z.object({ characterIds: z.array(z.string()).min(1) }) }),
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    const valid = (await ownedCharacters(req, req.body.characterIds)).map((c) => c._id.toString());
    if (!valid.length) throw new AppError(400, 'No valid characters provided');

    const existing = new Set(group.members.map((m) => m.toString()));
    for (const id of valid) if (!existing.has(id)) group.members.push(id);
    await group.save();
    await group.populate('members', MEMBER_POPULATE);
    res.json({ success: true, group });
  })
);

router.delete(
  '/:id/members/:characterId',
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    if (!isObjectId(req.params.characterId)) throw new AppError(400, 'Invalid character id');

    group.members = group.members.filter((m) => m.toString() !== req.params.characterId);
    await group.save();
    await group.populate('members', MEMBER_POPULATE);
    res.json({ success: true, group });
  })
);

router.put(
  '/:id/members/reorder',
  validate({ body: z.object({ memberIds: z.array(z.string()) }) }),
  asyncHandler(async (req, res) => {
    const group = await loadOwnedGroup(req, req.params.id);
    const current = new Set(group.members.map((m) => m.toString()));
    const ordered = req.body.memberIds.filter((id) => current.has(id));

    // Preserve any members not present in the reordered list.
    const remaining = group.members.filter((m) => !ordered.includes(m.toString()));
    group.members = [...ordered, ...remaining.map((m) => m.toString())];
    await group.save();
    await group.populate('members', MEMBER_POPULATE);
    res.json({ success: true, group });
  })
);

export default router;
