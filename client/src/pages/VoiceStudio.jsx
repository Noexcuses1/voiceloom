import { useEffect, useRef, useState } from 'react';
import { api, apiBlob } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import { EmptyState, Banner } from '../components/ui/EmptyState';
import { FullPageLoader, Spinner } from '../components/ui/Spinner';
import { formatDateTime, humanizeBytes, voiceCharId, withIds } from '../lib/utils';
import { VOICE_MODEL_HINT } from '../lib/constants';

const MAX_BYTES = 25 * 1024 * 1024;
const MIN_SECONDS = 15;
const MAX_SECONDS = 300;

export function VoiceStudio() {
  const toast = useToast();
  const [voices, setVoices] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  async function load() {
    const [{ voices }, { characters }, cfg] = await Promise.all([
      api('/api/voices'),
      api('/api/characters?archived=false'),
      api('/api/config'),
    ]);
    setVoices(withIds(voices));
    setCharacters(withIds(characters));
    setConfig(cfg);
  }

  useEffect(() => {
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDelete(voice) {
    if (!window.confirm(`Delete voice "${voice.name}"? This also removes it from ElevenLabs.`)) return;
    try {
      await api(`/api/voices/${voice.id}`, { method: 'DELETE' });
      await load();
      toast.success('Voice deleted');
    } catch (e) {
      toast.error(e.message);
    }
  }

  const charById = (id) => characters.find((c) => (c.id || c._id) === id);

  if (loading) return <FullPageLoader />;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Voice Studio</h1>
          <p className="mt-1 text-sm text-slate-400">Clone authorized voices and assign them to characters.</p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>
          <span className="text-lg leading-none">+</span> Clone a voice
        </button>
      </header>

      {config && !config.providers.elevenlabs && (
        <div className="mb-5">
          <Banner
            tone="warn"
            title="ElevenLabs is not configured"
          >
            Set <code className="rounded bg-black/30 px-1">ELEVENLABS_API_KEY</code> in the server environment to enable voice cloning and real-time calls.
          </Banner>
        </div>
      )}

      {voices.length ? (
        <div className="space-y-3">
          {voices.map((v) => {
            const char = voiceCharId(v) ? charById(voiceCharId(v)) : null;
            return (
              <div key={v.id} className="card flex flex-wrap items-center gap-4 p-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500/10 text-xl">🎙️</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-white">{v.name}</p>
                  <p className="text-xs text-slate-500">
                    {v.sourceDurationSec ? `${Math.round(v.sourceDurationSec)}s sample · ` : ''}
                    {humanizeBytes(v.sourceSizeBytes)} · {formatDateTime(v.createdAt)}
                  </p>
                  {v.error && <p className="mt-1 text-xs text-rose-400">{v.error}</p>}
                </div>

                <div className="flex items-center gap-2">
                  {char ? (
                    <span className="chip">
                      <Avatar name={char.name} src={char.avatarUrl} color={char.avatarColor} size="xs" /> {char.name}
                    </span>
                  ) : (
                    <span className="chip">Unassigned</span>
                  )}
                  {v.status === 'ready' ? (
                    <span className="chip !border-emerald-500/30 !text-emerald-300">Ready</span>
                  ) : (
                    <span className="chip !border-amber-500/30 !text-amber-300">Processing</span>
                  )}
                </div>

                <div className="flex gap-2">
                  {v.status === 'ready' && <PreviewButton voice={v} toast={toast} />}
                  <button className="btn-secondary !px-3 !py-2" onClick={() => handleDelete(v)}>
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="🎤"
          title="No voices yet"
          description="Upload a clean audio recording of a voice you own or have permission to clone."
          action={
            <button className="btn-primary" onClick={() => setShowCreate(true)}>
              Clone your first voice
            </button>
          }
        />
      )}

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Clone a new voice"
        size="lg"
      >
        <CloneForm
          characters={characters}
          elevenlabsReady={config?.providers?.elevenlabs}
          onDone={() => {
            setShowCreate(false);
            load().catch((e) => toast.error(e.message));
            toast.success('Voice cloned successfully');
          }}
        />
      </Modal>
    </div>
  );
}

function PreviewButton({ voice, toast }) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);

  async function handlePreview() {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    try {
      setPlaying(true);
      const { blob } = await apiBlob(`/api/voices/${voice.id}/preview`, {
        method: 'POST',
        body: { text: `Hi, I'm ${voice.name || 'your voice'}. This is how I sound.` },
      });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setPlaying(false);
      audio.play();
    } catch (e) {
      setPlaying(false);
      toast.error(e.message);
    }
  }

  return (
    <button className="btn-secondary !px-3 !py-2" onClick={handlePreview}>
      {playing ? 'Stop' : 'Preview'}
    </button>
  );
}

function CloneForm({ characters, elevenlabsReady, onDone }) {
  const toast = useToast();
  const [characterId, setCharacterId] = useState('');
  const [name, setName] = useState('');
  const [file, setFile] = useState(null);
  const [objectUrl, setObjectUrl] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const audioRef = useRef(null);

  useEffect(() => () => objectUrl && URL.revokeObjectURL(objectUrl), [objectUrl]);

  function handleFile(e) {
    const f = e.target.files?.[0];
    setError('');
    if (!f) return;

    const allowed = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/webm', 'audio/ogg', 'audio/x-m4a', 'audio/aac'];
    if (!allowed.includes(f.type)) {
      setError('Unsupported audio format. Use MP3, WAV, M4A, WebM or OGG.');
      return;
    }
    if (f.size > MAX_BYTES) {
      setError(`File is too large (${humanizeBytes(f.size)}). Maximum is ${humanizeBytes(MAX_BYTES)}.`);
      return;
    }

    const url = URL.createObjectURL(f);
    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      if (audio.duration < MIN_SECONDS) {
        setError(`Recording is too short (${Math.round(audio.duration)}s). Provide at least ${MIN_SECONDS} seconds.`);
      } else if (audio.duration > MAX_SECONDS) {
        setError(`Recording is too long (${Math.round(audio.duration)}s). Maximum is ${MAX_SECONDS} seconds.`);
      }
    };

    setFile(f);
    setObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    if (!name) setName(f.name.replace(/\.[^.]+$/, ''));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!file) return setError('Please choose an audio recording');
    if (!consent) return setError('You must confirm you have permission to clone this voice');

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('audio', file);
      fd.append('name', name);
      fd.append('consentConfirmed', 'true');
      fd.append('consentNote', 'I own this voice or have explicit permission to clone it.');
      if (characterId) fd.append('characterId', characterId);

      await api('/api/voices', { method: 'POST', body: fd, isForm: true });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!elevenlabsReady && (
        <Banner tone="warn" title="Voice provider not configured">
          Voice cloning will fail until ELEVENLABS_API_KEY is set on the server.
        </Banner>
      )}

      <div>
        <label className="label">Assign to character (optional)</label>
        <select className="field" value={characterId} onChange={(e) => setCharacterId(e.target.value)}>
          <option value="">— No character (standalone voice) —</option>
          {characters.map((c) => (
            <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="label">Voice name</label>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dad's voice" />
      </div>

      <div>
        <label className="label">Audio recording</label>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-ink-900/50 px-4 py-8 text-center transition hover:border-brand-500/40">
          <span className="text-3xl">🎧</span>
          <span className="text-sm text-slate-300">{file ? file.name : 'Click to upload an audio file'}</span>
          <span className="text-xs text-slate-500">{VOICE_MODEL_HINT}</span>
          <input type="file" accept="audio/*,.mp3,.wav,.m4a,.webm,.ogg" className="hidden" onChange={handleFile} />
        </label>
      </div>

      {objectUrl && (
        <div className="rounded-xl border border-white/10 bg-ink-900/50 p-3">
          <p className="mb-2 text-xs font-medium text-slate-400">Preview recording</p>
          <audio ref={audioRef} src={objectUrl} controls className="w-full" />
        </div>
      )}

      <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-ink-900/50 p-3">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-500" />
        <span className="text-sm text-slate-300">
          I confirm that I own this voice or have explicit permission from the voice owner to create a clone.
        </span>
      </label>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-sm text-rose-200">{error}</div>
      )}

      <div className="flex justify-end gap-3">
        <button type="submit" className="btn-primary" disabled={submitting || !elevenlabsReady}>
          {submitting ? <Spinner className="h-4 w-4" /> : 'Clone voice'}
        </button>
      </div>
    </form>
  );
}
