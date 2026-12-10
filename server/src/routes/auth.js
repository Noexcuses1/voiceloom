import { Router } from 'express';
import { z } from 'zod';
import User from '../models/User.js';
import { signToken, authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { asyncHandler, AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';

const router = Router();

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-z0-9_.-]+$/, 'Username may only contain letters, numbers, ".", "_" and "-"'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});

router.post(
  '/register',
  authLimiter,
  validate({ body: registerSchema }),
  asyncHandler(async (req, res) => {
    const { username, password } = req.body;

    // Fast path: reject an already-used username with a clear message. The
    // username is already normalized (trim + lowercase) by the zod schema and
    // the User model, so this lookup is consistent with what gets persisted.
    const exists = await User.findOne({ username }).lean();
    if (exists) throw new AppError(409, 'Username is already taken');

    const user = new User({ username });
    await user.setPassword(password);

    try {
      await user.save();
    } catch (err) {
      // Guard the TOCTOU race (two concurrent registrations for the same name)
      // and any phantom duplicate-key conflict. Only a genuine username clash
      // becomes a 409; every other database error stays a 500.
      if (err?.code === 11000 && err?.keyPattern?.username) {
        throw new AppError(409, 'Username is already taken');
      }
      throw err;
    }

    const token = signToken(user._id.toString());
    res.status(201).json({ success: true, token, user: user.toSafeJSON() });
  })
);

router.post(
  '/login',
  authLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) throw new AppError(401, 'Invalid username or password');

    // A partially-created account (missing/corrupt password hash) is a data
    // integrity problem, not a credential error — log it and reject without
    // leaking details, rather than throwing an opaque 500.
    if (!user.passwordHash) {
      logger.warn('Login attempted against account without a password hash', {
        userId: user._id.toString(),
      });
      throw new AppError(401, 'Invalid username or password');
    }

    const ok = await user.comparePassword(password);
    if (!ok) throw new AppError(401, 'Invalid username or password');

    const token = signToken(user._id.toString());
    res.json({ success: true, token, user: user.toSafeJSON() });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, user: req.user.toSafeJSON() });
  })
);

router.post('/logout', authenticate, asyncHandler(async (_req, res) => {
  // JWT is stateless; the client discards the token.
  res.json({ success: true });
}));

export default router;
