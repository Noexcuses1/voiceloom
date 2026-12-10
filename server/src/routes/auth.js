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

    logger.info('auth.register: reached backend', { username });

    // Fast path: reject an already-used username. The username is normalized
    // (trim + lowercase) by the zod schema and the User model, so this lookup
    // is consistent with what gets persisted.
    const exists = await User.findOne({ username }).lean();
    if (exists) {
      logger.info('auth.register: duplicate username', { username });
      throw new AppError(409, 'Username is already taken');
    }

    const user = new User({ username });
    await user.setPassword(password);

    try {
      await user.save();
    } catch (err) {
      if (err?.code === 11000) {
        const keyPattern = err.keyPattern || err.keyValue || {};
        const field = Object.keys(keyPattern)[0];
        logger.error('auth.register: insert rejected by unique index', {
          username,
          field,
          index: err.index || undefined,
          errmsg: err.errmsg || undefined,
        });

        // A genuine username clash is the only expected duplicate-key error.
        if (field === 'username') {
          throw new AppError(409, 'Username is already taken');
        }

        // A duplicate on any other field means a stale/incorrect unique index
        // exists in the database (e.g. an index on a field the schema no longer
        // has). That is a server misconfiguration, not a user error.
        throw new AppError(503, 'Registration temporarily unavailable. Please try again later.');
      }
      throw err;
    }

    logger.info('auth.register: success', { username, userId: user._id.toString() });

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

    logger.info('auth.login: reached backend', { username });

    const user = await User.findOne({ username });
    if (!user) {
      logger.info('auth.login: user not found', { username });
      throw new AppError(401, 'Invalid username or password');
    }

    // A partially-created account (missing/corrupt password hash) is a data
    // integrity problem, not a credential error — log it and reject without
    // leaking details, rather than throwing an opaque 500.
    if (!user.passwordHash) {
      logger.warn('auth.login: account without a password hash', {
        userId: user._id.toString(),
      });
      throw new AppError(401, 'Invalid username or password');
    }

    const ok = await user.comparePassword(password);
    if (!ok) {
      logger.info('auth.login: password mismatch', { username });
      throw new AppError(401, 'Invalid username or password');
    }

    logger.info('auth.login: success', { username });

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
