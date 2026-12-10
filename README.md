# VoiceLoom — AI Character Calling Platform

Build AI characters, give them cloned voices, and talk to them over real-time, low-latency voice calls. Supports single characters and an "AI Family" of many independent characters — each with its own personality, voice, memory and conversation history.

- **Frontend**: React + Vite + Tailwind CSS + React Router + Zustand
- **Backend**: Node.js + Express + MongoDB (Mongoose) + JWT + bcrypt
- **Voice**: ElevenLabs (voice cloning + Conversational AI over WebRTC for streaming, interruptible calls)
- **Storage**: Cloudinary for avatars (optional), MongoDB Atlas for data

---

## Table of contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Prerequisites](#prerequisites)
4. [Local setup](#local-setup)
5. [Environment variables](#environment-variables)
6. [Running locally](#running-locally)
7. [Deployment (Render + Vercel)](#deployment-render-backend--vercel-frontend)
8. [API overview](#api-overview)
9. [How the real-time call works](#how-the-real-time-call-works)
10. [Security notes](#security-notes)

---

## Features

- **Auth** — username + password registration/login, hashed passwords, JWT sessions, protected routes, per-user ownership isolation.
- **Character management** — create, edit, duplicate, archive, delete; favourite; avatar (upload + colour); up to **20,000 words** of personality/background (never silently truncated).
- **AI Family → AI Social Circles** — rename-free groups (family, friends, colleagues, custom) with many independent characters per group; add/remove/reorder members; move characters between groups; delete groups without deleting characters.
- **Character relationships & gender** — optional, independent fields (Father, Best Friend, Colleague, Custom…); gender never implies a relationship.
- **Per-character voices** — assign a different voice to every character from cloned voices *or* premade ElevenLabs library voices (with previews), no cloning required.
- **Group conversations** — bring multiple characters together with real AI turn-taking and per-character voice generation (DeepSeek orchestrator + ElevenLabs TTS).
- **Voice cloning** — upload an audio sample (validated format/duration/size), preview it, confirm consent, clone via ElevenLabs, preview and assign the cloned voice.
- **Real-time calling** — WebRTC streaming audio, live waveform, mute, pause/resume, end call, live transcript, character switching, connection/error states.
- **Personality & memory engine** — core instructions + retrieval over large background documents + relevant long-term memories + recent history, injected per call.
- **Call history** — saved transcripts, revisit and delete records.
- **Memories** — view, add, edit, delete; auto-extraction from calls (DeepSeek when configured, heuristic fallback).
- **Responsive** — mobile-first, works on desktop/tablet/phone.

---

## Architecture

```
Agentic/
├── client/        React SPA (Vite)
├── server/        Express API
└── package.json   workspace scripts (local dev)
```

The backend exposes a REST API under `/api`. The frontend talks to it via `fetch`. Real-time calls use the ElevenLabs Conversational AI **WebRTC** connection: the server issues a short-lived **conversation token** (never exposing the API key to the browser) and the browser connects directly to ElevenLabs.

Provider integrations are wrapped behind thin service modules (`server/src/services/voice` and `server/src/services/ai`) so they can be swapped without touching routes or UI.

---

## Prerequisites

- Node.js **20+** (22 recommended)
- A [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (free tier is fine)
- An [ElevenLabs](https://elevenlabs.io) account + API key
- (Optional) [DeepSeek](https://platform.deepseek.com) API key for memory extraction
- (Optional) [Cloudinary](https://cloudinary.com) account for avatar storage

---

## Local setup

### 1. Install dependencies

```bash
# from the repo root
npm install                  # dev tooling (concurrently)
cd server && npm install     # backend
cd ../client && npm install  # frontend
```

### 2. Configure the server

```bash
cp .env.example server/.env
```

Edit `server/.env` and set at minimum:

```env
MONGODB_URI=mongodb+srv://USER:PASS@cluster.mongodb.net/voiceloom
JWT_SECRET=some-long-random-string
ELEVENLABS_API_KEY=sk_...
```

### 3. Configure the client (optional)

```bash
cp client/.env.example client/.env
```

`VITE_API_URL` can be left empty during local dev — the Vite dev server proxies `/api` to `http://localhost:4000`.

### 4. Run

```bash
# from the repo root (runs both)
npm run dev
```

- Client: http://localhost:5173
- API: http://localhost:4000/api

---

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `PORT` | no | API port (default `4000`) |
| `MONGODB_URI` | **yes** | MongoDB Atlas connection string |
| `JWT_SECRET` | **yes** | Secret for signing JWTs |
| `JWT_EXPIRES_IN` | no | Token lifetime (default `7d`) |
| `CLIENT_ORIGINS` | no | Comma-separated allowed CORS origins (prod) |
| `ELEVENLABS_API_KEY` | **yes** | ElevenLabs API key (cloning + calling) |
| `ELEVENLABS_API_BASE` | no | API base (default `https://api.elevenlabs.io`) |
| `ELEVENLABS_TTS_MODEL` | no | Call TTS model (default `eleven_v3_conversational`) |
| `ELEVENLABS_LLM` | no | Call LLM (default `gpt-4o-mini`) |
| `ELEVENLABS_TURN_TIMEOUT_SEC` | no | Turn timeout in seconds; `-1` or `1`–`300` (default `120`) |
| `DEEPSEEK_API_KEY` | no | Memory extraction (optional) |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | no | Avatar storage (optional) |

Client:

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | no | API base URL in production |

---

## Running locally

```bash
npm run dev          # run client + server together (root)
npm run dev:server   # server only (auto-reload)
npm run dev:client   # client only
npm run build        # build the client for production
```

Production smoke test of the client build:

```bash
cd client && npm run build && npm run start   # serves dist on PORT (default 3000)
```

---

## Deployment (Render backend + Vercel frontend)

The app deploys as **two services**:
- **Backend API** → Render (Node.js web service)
- **Frontend** → Vercel (Vite static site)

The real-time voice call is WebRTC between the browser and ElevenLabs directly (no WebSocket proxy on our backend), so the split is straightforward.

### 1. MongoDB Atlas

Create a cluster and a database user, then copy the connection string.

### 2. Backend on Render

A `render.yaml` Blueprint (backend-only) is included. Deploy with it, or create the service manually:

| Setting | Value |
| --- | --- |
| Root Directory | `server` |
| Runtime | Node |
| Build command | `npm install` |
| Start command | `npm start` |
| Health check path | `/api/health` |

Environment variables:

| Variable | Required | Notes |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` |
| `MONGODB_URI` | **yes** | MongoDB Atlas connection string |
| `JWT_SECRET` | **yes** | Long random string |
| `ELEVENLABS_API_KEY` | **yes** | For voice cloning + calling |
| `CLIENT_ORIGINS` | **yes** | Your Vercel frontend URL, e.g. `https://your-app.vercel.app` |
| `DEEPSEEK_API_KEY` | no | Memory extraction |
| `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET` | no | Avatar storage (else stored inline in MongoDB) |

> `PORT` is provided automatically by Render — do not set it.

### 3. Frontend on Vercel

Import the repo into Vercel with **Root Directory = `client`**:

| Setting | Value |
| --- | --- |
| Framework preset | Vite |
| Root Directory | `client` |
| Build command | `npm run build` |
| Output directory | `dist` |

Environment variables:

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | **yes** | Your Render backend URL, e.g. `https://your-backend.onrender.com` |

> `client/vercel.json` already configures SPA rewrites so direct URL refreshes (e.g. `/characters`) work.

### 4. Wire them together

1. Deploy the backend first and copy its `https://...onrender.com` URL.
2. Set that URL as `VITE_API_URL` in Vercel (redeploy after setting it — it is baked in at build time).
3. Set the Vercel URL (e.g. `https://your-app.vercel.app`) as `CLIENT_ORIGINS` on the Render backend.

---

## API overview

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/auth/register` | Register |
| `POST` | `/api/auth/login` | Login |
| `GET` | `/api/auth/me` | Current user |
| `GET` | `/api/dashboard` | Dashboard aggregates |
| `GET/POST` | `/api/characters` | List / create characters |
| `GET/PUT/DELETE` | `/api/characters/:id` | Read / update / delete |
| `POST` | `/api/characters/:id/duplicate` | Duplicate |
| `POST` | `/api/characters/:id/archive` | Toggle archive |
| `POST` | `/api/characters/:id/favorite` | Toggle favourite |
| `POST` | `/api/characters/:id/avatar` | Upload avatar (multipart) |
| `PUT` | `/api/characters/:id/voice` | Assign a cloned voice |
| `GET/POST` | `/api/voices` | List voices / clone (multipart) |
| `GET` | `/api/voices/library` | Premade/shared ElevenLabs voices |
| `POST` | `/api/voices/preview` | Synthesize a preview for any voice id |
| `DELETE` | `/api/voices/:id` | Delete voice |
| `POST` | `/api/voices/:id/preview` | Synthesize a voice preview |
| `PUT/DELETE` | `/api/characters/:id/premade-voice` | Assign / remove a premade voice |
| `GET/POST` | `/api/groups` | List / create groups |
| `GET/PUT/DELETE` | `/api/groups/:id` | Read / update / delete a group |
| `POST/DELETE` | `/api/groups/:id/members` | Add / remove members |
| `PUT` | `/api/groups/:id/members/reorder` | Reorder members |
| `GET/POST` | `/api/group-conversations` | List / start group conversations |
| `GET/DELETE` | `/api/group-conversations/:id` | Read / delete a group conversation |
| `POST` | `/api/group-conversations/:id/message` | Send a message (orchestrated turn) |
| `POST` | `/api/group-conversations/:id/end` | End a group conversation |
| `GET/POST` | `/api/memories` | List / add memories |
| `PUT/DELETE` | `/api/memories/:id` | Edit / delete a memory |
| `GET` | `/api/conversations` | List conversations |
| `GET/DELETE` | `/api/conversations/:id` | Read / delete a conversation |
| `GET` | `/api/calls` | Call history |
| `GET/DELETE` | `/api/calls/:id` | Read / delete a call |
| `POST` | `/api/calls/start` | Start a call (returns WebRTC token) |
| `POST` | `/api/calls/:id/end` | Finalize a call (save transcript) |
| `POST` | `/api/calls/:id/abort` | Abort a call |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/config` | Provider configuration status |

All routes (except auth/config/health) require `Authorization: Bearer <token>`.

---

## How the real-time call works

1. The user opens `/call/:characterId`.
2. The client calls `POST /api/calls/start`. The server:
   - verifies ownership,
   - ensures the character has a cloned voice,
   - builds the character's context (core personality + retrieved background + relevant memories + recent history),
   - ensures a Conversational AI agent exists for that character+voice (cached, regenerated on personality/voice changes),
   - requests a short-lived **conversation token** from ElevenLabs.
3. The client connects to ElevenLabs over **WebRTC** using `@elevenlabs/client`'s `Conversation.startSession` (the API key never reaches the browser).
4. Audio streams both ways; interruptions are supported by the Conversational AI turn config. The transcript is captured from `onMessage` events.
5. On end, `POST /api/calls/:id/end` persists the transcript, call duration and status, and triggers memory extraction.

**Character switching** finalizes the current call and starts a fresh session (fresh agent + conversation + context) for the new character, so no personality or memory leaks across characters.

**No fake responses**: if `ELEVENLABS_API_KEY` is missing, the API returns a clear `503` and the UI shows a setup banner instead of pretending a call or clone succeeded.

---

## How group conversations work

ElevenLabs Conversational AI is designed for a single agent (one voice + one prompt) per WebRTC session, so it cannot host several characters speaking with different voices in one live call. Group conversations therefore use a **backend orchestrator**:

1. The user sends a message (optionally addressed to one character).
2. A **DeepSeek "director"** decides which participant speaks next (or ends the turn).
3. The chosen character's reply is generated by DeepSeek using **only that character's** personality, background and private memories.
4. The reply is synthesized with that character's own ElevenLabs voice (cloned or premade) and returned as audio.
5. Steps 2–4 repeat for a bounded number of turns, giving natural back-and-forth without simultaneous speech.

Requirements/limitations:

- **DeepSeek is required** for group conversations (`DEEPSEEK_API_KEY`). Without it the UI shows a banner and the API returns `503 DEEPSEEK_NOT_CONFIGURED` — it never fabricates responses.
- Each character's private memories stay private; only the shared transcript is passed between turns.
- Group messages are stored in the group conversation and do not pollute individual character histories.
- The turn loop is capped (default 4 replies per user message) to control cost and latency.
- The plain TTS endpoint uses `eleven_turbo_v2_5` (configurable via `ELEVENLABS_TTS_SYNTHESIS_MODEL`); the conversational-call TTS model (`eleven_v3_conversational`) is not valid on that endpoint.

---

## Security notes

- Passwords hashed with bcrypt (12 rounds).
- JWT authentication on all protected routes; every query is scoped by `owner`.
- Provider API keys live **only** in server environment variables.
- Uploads are size/type-limited; voice cloning requires explicit consent confirmation.
- Rate limiting on auth, API and voice-cloning endpoints.
- MongoDB query sanitization and Helmet headers enabled.
- Transcripts and personal information are stored only for the authenticated owner.
