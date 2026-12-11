import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Conversation, stripAudioTags } from '@elevenlabs/client';
import { api } from '../../lib/api';
import { useToast } from '../../components/ui/Toast';
import { Avatar } from '../../components/ui/Avatar';
import { Waveform } from '../../components/call/Waveform';
import { Spinner } from '../../components/ui/Spinner';
import { WakeScreen } from '../../components/WakeScreen';
import { checkServerHealth } from '../../lib/serverWake';
import { formatDuration } from '../../lib/utils';
import {
  detectMicrophoneSupport,
  mapMediaError,
  requestMicrophonePermission,
  stopStreamTracks,
} from '../../lib/mediaAccess';

const STATUS_LABEL = {
  idle: 'Ready',
  preparing: 'Preparing…',
  connecting: 'Connecting…',
  connected: 'Connected',
  disconnecting: 'Ending…',
  ended: 'Ended',
  error: 'Error',
};

export function CallScreen() {
  const { characterId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [phase, setPhase] = useState('idle');
  const [mode, setMode] = useState('listening');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [character, setCharacter] = useState(null);
  const [characters, setCharacters] = useState([]);
  const [transcript, setTranscript] = useState([]);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const [switchOpen, setSwitchOpen] = useState(false);
  const [serverState, setServerState] = useState('checking'); // checking | awake | sleeping

  const conversationRef = useRef(null);
  const callRef = useRef(null);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const transcriptRef = useRef([]);
  const startingRef = useRef(false);

  const pushTranscript = useCallback((entry) => {
    transcriptRef.current = [...transcriptRef.current, entry];
    setTranscript(transcriptRef.current);
  }, []);

  const finalize = useCallback(
    async (status) => {
      if (!callRef.current || callRef.current.finalized) return;

      const { callSessionId } = callRef.current;
      // Only finalize calls that were actually created on the backend. A failed
      // startup never gets a session id, so there is nothing to end.
      if (!callSessionId) {
        callRef.current.finalized = true;
        clearInterval(timerRef.current);
        return;
      }

      callRef.current.finalized = true;
      clearInterval(timerRef.current);

      const { conversationId } = callRef.current;
      const durationSeconds = (Date.now() - startedAtRef.current) / 1000;
      const transcript = transcriptRef.current;

      try {
        await api(`/api/calls/${callSessionId}/end`, {
          method: 'POST',
          body: {
            transcript: transcript.map((t) => ({ role: t.role, content: t.content })),
            durationSeconds,
            status: status === 'completed' ? 'completed' : 'aborted',
            providerConversationId: callRef.current.providerConversationId,
          },
        });
      } catch (e) {
        console.error('Failed to finalize call', e);
      }
      return { durationSeconds, conversationId };
    },
    []
  );

  const startTimer = useCallback(() => {
    startedAtRef.current = Date.now();
    clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setDuration((Date.now() - startedAtRef.current) / 1000);
    }, 500);
  }, []);

  const connect = useCallback(
    async (token, dynamicVariables) => {
      setPhase('connecting');
      try {
        const conversation = await Conversation.startSession({
          conversationToken: token,
          connectionType: 'webrtc',
          dynamicVariables,
          onConnect: ({ conversationId }) => {
            if (callRef.current) callRef.current.providerConversationId = conversationId;
            setPhase('connected');
            setError('');
          },
          onMessage: ({ message, source }) => {
            if (!message || !message.trim()) return;
            const role = source === 'user' ? 'user' : 'assistant';
            // Strip expressive audio tags (e.g. [happy], [sad]) that the model
            // may add when expressive mode is on, so the transcript stays clean.
            const content = source === 'assistant' ? stripAudioTags(message) : message;
            if (!content.trim()) return;
            const prev = transcriptRef.current;
            const last = prev[prev.length - 1];
            if (last && last.role === role && last.content === content) return;
            pushTranscript({ role, content });
          },
          onModeChange: ({ mode: m }) => setMode(m),
          onStatusChange: ({ status }) => {
            if (status === 'connected') setPhase('connected');
          },
          onError: (message) => {
            console.error('Conversation error', message);
            setError(message || 'Connection error');
          },
          onDisconnect: (details) => {
            const reason = details?.reason;
            if (reason === 'error' || reason === 'agent') {
              setPhase('ended');
              finalize('aborted');
            }
          },
        });

        conversationRef.current = conversation;
        startTimer();
      } catch (err) {
        console.error('Failed to start session', err);
        const friendly = mapMediaError(err);
        setError(
          friendly?.message || 'Unable to start the call. Check your microphone permissions.'
        );
        setPhase('error');
        finalize('aborted');
      }
    },
    [pushTranscript, startTimer, finalize]
  );

  const startCall = useCallback(
    async (id) => {
      // Guard against duplicate/concurrent start requests.
      if (callRef.current?.starting) return;

      setPhase('preparing');
      setError('');
      setTranscript([]);
      transcriptRef.current = [];
      setDuration(0);
      setPaused(false);
      setMuted(false);
      callRef.current = { characterId: id, finalized: false, starting: true };

      try {
        const res = await api('/api/calls/start', { method: 'POST', body: { characterId: id } });

        if (!res?.callSessionId || !res?.conversationToken) {
          throw new Error('The server did not return a valid call session.');
        }

        callRef.current.callSessionId = res.callSessionId;
        callRef.current.conversationId = res.conversationId;
        setCharacter(res.character);
        await connect(res.conversationToken, res.dynamicVariables);
      } catch (err) {
        console.error('Call start failed', err);
        const friendly = mapMediaError(err);
        setError(friendly?.message || 'Unable to start call');
        setPhase('error');
      } finally {
        if (callRef.current) callRef.current.starting = false;
      }
    },
    [connect]
  );

  // Start the call only after an explicit user gesture. On iOS Safari the
  // microphone permission prompt (and audio unlock) must happen within a user
  // gesture; auto-starting from an effect meant the gesture had already expired
  // by the time `getUserMedia` ran, so Safari never showed the prompt.
  async function handleStart() {
    if (startingRef.current || callRef.current?.starting) return;
    startingRef.current = true;

    try {
      setError('');

      const support = detectMicrophoneSupport();
      if (!support.ok) {
        setPhase('error');
        setError(support.message);
        return;
      }

      // Request permission now, inside the tap handler, so the prompt can show.
      // The probe stream is released immediately — the granted permission persists
      // for the session and lets the ElevenLabs client request the mic again.
      let probe = null;
      try {
        probe = await requestMicrophonePermission();
      } catch (err) {
        setPhase('error');
        setError(err?.message || 'Unable to access the microphone.');
        return;
      } finally {
        stopStreamTracks(probe);
      }

      await startCall(characterId);
    } finally {
      startingRef.current = false;
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ready = await checkServerHealth();
      if (!cancelled) setServerState(ready ? 'awake' : 'sleeping');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (serverState !== 'awake') return;

    api('/api/characters?archived=false')
      .then(({ characters }) => setCharacters(characters))
      .catch(() => {});

    return () => {
      clearInterval(timerRef.current);
      const conversation = conversationRef.current;
      conversationRef.current = null;
      if (conversation) {
        conversation.endSession().catch(() => {});
      }
      // Only finalize if a real call session was created; finalize is a no-op
      // otherwise and will never issue a request to /api/calls/undefined/end.
      if (callRef.current && !callRef.current.finalized) {
        finalize('aborted');
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverState, characterId]);

  async function handleEnd() {
    setPhase('disconnecting');
    try {
      if (conversationRef.current) await conversationRef.current.endSession();
    } catch {}
    await finalize('completed');
    setPhase('ended');
  }

  async function handleSwitch(newId) {
    if (newId === callRef.current?.characterId) return setSwitchOpen(false);
    setSwitchOpen(false);

    setPhase('disconnecting');
    try {
      if (conversationRef.current) await conversationRef.current.endSession();
    } catch {}
    await finalize('completed');

    conversationRef.current = null;
    startCall(newId);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    conversationRef.current?.setMicMuted(next || paused);
  }

  function togglePause() {
    const next = !paused;
    setPaused(next);
    const conv = conversationRef.current;
    if (conv) {
      conv.setMicMuted(next || muted);
      conv.setVolume({ volume: next ? 0 : 1 });
    }
  }

  const isActive = phase === 'connecting' || phase === 'connected';

  // Before the call starts we haven't fetched the character via /api/calls/start,
  // so fall back to the characters list (loaded for the switch menu) to show who
  // the user is about to call.
  const idleCharacter = characters.find((c) => (c.id || c._id) === characterId) || null;
  const displayCharacter = character || idleCharacter;

  if (serverState === 'checking') {
    return (
      <div className="flex h-screen items-center justify-center bg-ink-950">
        <Spinner className="h-8 w-8 text-brand-400" />
      </div>
    );
  }

  if (serverState === 'sleeping') {
    return (
      <WakeScreen onReady={() => setServerState('awake')} onCancel={() => navigate('/dashboard')} />
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* Top bar */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3">
        <button
          onClick={() => (isActive ? handleEnd() : navigate('/dashboard'))}
          className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-white"
        >
          <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path d="M12.79 5.23a.75.75 0 01-.02 1.06L8.83 10l3.94 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" /></svg>
          {isActive ? 'End & exit' : 'Back'}
        </button>

        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              phase === 'connected' ? 'bg-emerald-400' : phase === 'error' ? 'bg-rose-400' : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span className="text-sm text-slate-400">{STATUS_LABEL[phase]}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSwitchOpen(true)}
            className="btn-secondary !px-3 !py-1.5 text-xs"
            disabled={!characters.length || !isActive}
          >
            Switch character
          </button>
        </div>
      </div>

      {/* Main area */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6 overflow-y-auto px-4 py-8">
        <div className="relative">
          {isActive && (
            <span className="absolute inset-0 animate-pulse-ring rounded-full bg-brand-500/30" />
          )}
          <div className="relative">
            {displayCharacter ? (
              <Avatar name={displayCharacter.name} src={displayCharacter.avatarUrl} color={displayCharacter.avatarColor} size="2xl" />
            ) : (
              <div className="flex h-40 w-40 items-center justify-center rounded-full bg-white/5">
                <Spinner className="h-8 w-8 text-brand-400" />
              </div>
            )}
          </div>
        </div>

        <div className="text-center">
          <h1 className="text-2xl font-bold text-white">{displayCharacter?.name || '…'}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {phase === 'connected' ? (mode === 'speaking' ? 'Speaking…' : paused ? 'Paused' : 'Listening…') : STATUS_LABEL[phase]}
          </p>
          {phase !== 'idle' && phase !== 'error' && phase !== 'ended' && (
            <p className="mt-2 font-mono text-lg text-slate-300 tabular-nums">{formatDuration(duration)}</p>
          )}
        </div>

        {phase !== 'idle' && (
          <div className="w-full max-w-md">
            <Waveform conversation={conversationRef.current} source="input" active={isActive && !muted && !paused} />
            <div className="mt-2">
              <Waveform conversation={conversationRef.current} source="output" active={isActive && mode === 'speaking' && !paused} height={48} />
            </div>
          </div>
        )}

        {error && (
          <div className="max-w-md rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}

        {phase === 'error' && (
          <div className="flex gap-3">
            <button className="btn-primary" onClick={handleStart}>Retry</button>
            <button className="btn-secondary" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
          </div>
        )}

        {phase === 'ended' && (
          <div className="flex gap-3">
            <button className="btn-primary" onClick={handleStart}>Call again</button>
            <button className="btn-secondary" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
          </div>
        )}

        {phase === 'idle' && (
          <div className="flex flex-col items-center gap-4">
            <button className="btn-primary !px-8 !py-4 text-lg" onClick={handleStart}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24 11.36 11.36 0 003.56.57 1 1 0 011 1V20a1 1 0 01-1 1C10.85 21 4 14.15 4 5a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1.01l-2.2 2.21z" />
              </svg>
              Start call
            </button>
            <p className="max-w-xs text-center text-xs text-slate-500">
              You'll be asked to allow microphone access. Make sure you're on a secure (HTTPS) connection.
            </p>
          </div>
        )}

        {transcript.length > 0 && (
          <div className="w-full max-w-md rounded-2xl border border-white/[0.06] bg-ink-900/50 p-3">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500">Transcript</p>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {transcript.map((t, i) => (
                <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-3 py-2 text-sm ${
                      t.role === 'user' ? 'bg-brand-600 text-white' : 'bg-white/[0.06] text-slate-200'
                    }`}
                  >
                    {t.content}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      {isActive && (
        <div className="border-t border-white/[0.06] px-4 py-5">
          <div className="mx-auto flex max-w-lg items-center justify-center gap-4">
            <ControlButton label={muted ? 'Unmute' : 'Mute'} active={muted} onClick={toggleMute}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                {muted ? (
                  <path d="M16.5 12A4.5 4.5 0 0012 7.5v1.8l2.83 2.83c.1-.33.17-.67.17-1.13zM19 12c0 2.03-.87 3.86-2.25 5.13l1.41 1.41A9.97 9.97 0 0021 12h-2zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v-2.06a8.99 8.99 0 003.69-5.37L12 8.34V4L7 9H5.73L4.27 3zM19 12c0 .55-.06 1.08-.16 1.6l2.07 2.07c.4-.9.66-1.9.75-2.97H19zM12 19.9l-2.1-2.1h1.56L12 19.9z" />
                ) : (
                  <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm5-3c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                )}
              </svg>
            </ControlButton>

            <ControlButton label={paused ? 'Resume' : 'Pause'} active={paused} onClick={togglePause}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                {paused ? (
                  <path d="M8 5v14l11-7z" />
                ) : (
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                )}
              </svg>
            </ControlButton>

            <button
              onClick={handleEnd}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/40 transition hover:bg-rose-500 active:scale-95"
              aria-label="End call"
            >
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .4-.23.74-.56.9-.98.5-1.87 1.2-2.62 2.05-.23.26-.2.66.07.89L6.4 18.7c.24.2.59.16.79-.06.88-.95 1.6-1.73 2.9-2.1.39-.11.66-.47.66-.88V13.5c.4-.1.83-.18 1.25-.24v5.79c0 .52.43.95.95.95h.1c.52 0 .95-.43.95-.95v-5.79c.42.06.85.14 1.25.24v2.16c0 .41.27.77.66.88 1.3.37 2.02 1.15 2.9 2.1.2.22.55.26.79.06l2.11-1.66c.27-.23.3-.63.07-.89-.75-.85-1.64-1.55-2.62-2.05-.33-.16-.56-.5-.56-.9v-3.1c-1.45-.47-3-.72-4.6-.72z" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Character switcher */}
      {switchOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70" onClick={() => setSwitchOpen(false)} />
          <div className="card relative z-10 w-full max-w-md animate-slide-up p-6">
            <h3 className="mb-4 text-lg font-semibold text-white">Switch character</h3>
            <div className="max-h-[60vh] space-y-2 overflow-y-auto">
              {characters.map((c) => {
                const id = c.id || c._id;
                const isCurrent = id === callRef.current?.characterId;
                return (
                  <button
                    key={id}
                    onClick={() => handleSwitch(id)}
                    disabled={isCurrent}
                    className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                      isCurrent ? 'border-brand-500/50 bg-brand-500/10' : 'border-white/10 hover:border-white/20'
                    }`}
                  >
                    <Avatar name={c.name} src={c.avatarUrl} color={c.avatarColor} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-white">{c.name}</p>
                      <p className="text-xs text-slate-500">{c.tagline || c.category}</p>
                    </div>
                    {isCurrent && <span className="text-xs font-semibold text-brand-300">Current</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ControlButton({ label, active, onClick, children }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1.5" aria-label={label}>
      <span
        className={`flex h-14 w-14 items-center justify-center rounded-full border transition ${
          active ? 'border-brand-500 bg-brand-500/20 text-brand-200' : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
        }`}
      >
        {children}
      </span>
      <span className="text-[11px] text-slate-400">{label}</span>
    </button>
  );
}
