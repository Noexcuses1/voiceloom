import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoSanitize from 'express-mongo-sanitize';
import env from './config/env.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/auth.js';
import characterRoutes from './routes/characters.js';
import voiceRoutes from './routes/voices.js';
import memoryRoutes from './routes/memories.js';
import conversationRoutes from './routes/conversations.js';
import callRoutes from './routes/calls.js';
import dashboardRoutes from './routes/dashboard.js';
import configRoutes from './routes/config.js';
import groupRoutes from './routes/groups.js';
import groupConversationRoutes from './routes/groupConversations.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Directory containing the built React client (Vite outputs to client/dist).
const clientDist = env.clientDistPath || path.resolve(__dirname, '../../client/dist');

const corsOrigin = env.isProd
  ? (origin, cb) => {
      if (!origin || env.clientOrigins.includes(origin) || env.clientOrigins.includes('*')) {
        cb(null, true);
      } else {
        cb(null, false);
      }
    }
  : true;

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // CSP is disabled because the WebRTC client loads audio-processing
      // worklets from blob: URLs at call time. Other helmet protections remain.
      contentSecurityPolicy: false,
    })
  );
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(mongoSanitize());

  app.use('/uploads', express.static(path.resolve(__dirname, '../uploads'), { maxAge: '7d' }));

  const healthPayload = () => ({ status: 'ok', uptime: process.uptime(), timestamp: Date.now() });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/health', (_req, res) => {
    res.json(healthPayload());
  });

  app.use('/api', apiLimiter);
  app.use('/api/config', configRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/characters', characterRoutes);
  app.use('/api/voices', voiceRoutes);
  app.use('/api/memories', memoryRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/calls', callRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/groups', groupRoutes);
  app.use('/api/group-conversations', groupConversationRoutes);

  // Serve the built client (single-service deployment on Render).
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist, { index: 'index.html', maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
      // A request for a missing hashed asset (e.g. /assets/App-<hash>.js from a
      // stale browser tab) must 404 rather than return index.html, otherwise the
      // browser receives HTML where it expected JavaScript.
      if (/\/assets\/.*\.(js|css|mjs|json|svg|png|jpg|jpeg|webp|woff2?|ico)$/i.test(req.path)) {
        return next();
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
