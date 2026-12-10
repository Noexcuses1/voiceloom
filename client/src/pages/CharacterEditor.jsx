import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Link, useLocation } from 'react-router-dom';
import { api, apiBlob } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { Spinner } from '../components/ui/Spinner';
import { Modal } from '../components/ui/Modal';
import { countWords, idOf, voiceCharId, withIds } from '../lib/utils';
import { MAX_PERSONALITY_WORDS, GENDER_OPTIONS, RELATIONSHIP_GROUPS } from '../lib/constants';

const EMPTY = {
  name: '',
  tagline: '',
  description: '',
  category: '',
  gender: '',
  relationship: '',
  avatarColor: '',
  personalityInstructions: '',
  backgroundInformation: '',
  behaviourRules: '',
  communicationStyle: '',
  emotionalCharacteristics: '',
  relationshipWithUser: '',
  greeting: '',
  isFavorite: false,
  inFamily: false,
  premadeVoiceId: '',
  premadeVoiceName: '',
};

const FIELD_DEFS = [
  { key: 'personalityInstructions', label: 'Personality Instructions', hint: 'How should this character think and behave?' },
  { key: 'backgroundInformation', label: 'Background Information', hint: 'Backstory, world facts and knowledge (up to 20,000 words total).' },
  { key: 'behaviourRules', label: 'Behaviour Rules', hint: 'Hard rules the character must follow.' },
  { key: 'communicationStyle', label: 'Communication Style', hint: 'Tone, vocabulary, pacing, quirks.' },
  { key: 'emotionalCharacteristics', label: 'Emotional Characteristics', hint: 'Mood, temperament, emotional range.' },
  { key: 'relationshipWithUser', label: 'Relationship With You', hint: 'How the character relates to the user.' },
];

const COLORS = ['#6366f1', '#8b5cf6', '#d946ef', '#ec4899', '#f43f5e', '#f59e0b', '#10b981', '#14b8a6', '#0ea5e9', '#3b82f6'];

const RELATIONSHIP_OPTIONS = RELATIONSHIP_GROUPS.flatMap((g) => g.options);

export function CharacterEditor() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [form, setForm] = useState(() => ({ ...EMPTY, ...(location.state?.prefill || {}) }));
  const [voices, setVoices] = useState([]);
  const [libraryVoices, setLibraryVoices] = useState([]);
  const [showLibrary, setShowLibrary] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    api('/api/voices')
      .then(({ voices }) => setVoices(withIds(voices).filter((v) => v.status === 'ready')))
      .catch(() => {});

    api('/api/voices/library')
      .then(({ voices: lib }) => setLibraryVoices(lib || []))
      .catch(() => {});

    if (isEdit) {
      api(`/api/characters/${id}`)
        .then(({ character }) =>
          setForm({
            ...EMPTY,
            ...Object.fromEntries(Object.entries(character).filter(([k]) => k in EMPTY)),
            id: character.id,
            avatarUrl: character.avatarUrl,
          })
        )
        .catch((e) => toast.error(e.message))
        .finally(() => setLoading(false));
    }
  }, [id, isEdit]);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const wordCount = useMemo(
    () =>
      FIELD_DEFS.reduce((sum, f) => sum + countWords(form[f.key]), 0) +
      countWords(form.description) +
      countWords(form.greeting),
    [form]
  );

  async function handleSave() {
    if (!form.name.trim()) {
      toast.error('Name is required');
      return;
    }
    if (wordCount > MAX_PERSONALITY_WORDS) {
      toast.error(`Personality exceeds the ${MAX_PERSONALITY_WORDS.toLocaleString()}-word limit`);
      return;
    }

    setSaving(true);
    try {
      let character;
      if (isEdit) {
        const res = await api(`/api/characters/${id}`, { method: 'PUT', body: form });
        character = res.character;
      } else {
        const res = await api('/api/characters', { method: 'POST', body: form });
        character = res.character;
      }

      if (avatarFile) {
        setUploading(true);
        const fd = new FormData();
        fd.append('avatar', avatarFile);
        await api(`/api/characters/${character.id}/avatar`, { method: 'POST', body: fd, isForm: true });
        setUploading(false);
      }

      toast.success(isEdit ? 'Character saved' : 'Character created');
      navigate(isEdit ? '/characters' : `/characters/${character.id}/edit`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
      setUploading(false);
    }
  }

  async function handleAvatarChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarFile(file);

    if (isEdit) {
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append('avatar', file);
        const { avatarUrl } = await api(`/api/characters/${id}/avatar`, { method: 'POST', body: fd, isForm: true });
        setForm((f) => ({ ...f, avatarUrl }));
        toast.success('Avatar updated');
      } catch (err) {
        toast.error(err.message);
      } finally {
        setUploading(false);
      }
    }
  }

  if (loading) return <div className="mx-auto max-w-4xl px-4 py-8"><Spinner /></div>;

  const currentVoiceId = form.id ? voices.find((v) => voiceCharId(v) === form.id)?.id : null;
  const isCustomRel = Boolean(form.relationship) && !RELATIONSHIP_OPTIONS.includes(form.relationship);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div>
          <Link to="/characters" className="text-sm text-slate-500 hover:text-slate-300">← Back</Link>
          <h1 className="mt-1 text-2xl font-bold text-white">{isEdit ? 'Edit character' : 'New character'}</h1>
        </div>
        <button className="btn-primary" onClick={handleSave} disabled={saving || uploading}>
          {(saving || uploading) ? <Spinner className="h-4 w-4" /> : isEdit ? 'Save changes' : 'Create character'}
        </button>
      </header>

      <div className="space-y-6">
        <section className="card p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Basics</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Name *</label>
              <input className="field" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Luna" maxLength={60} />
            </div>
            <div>
              <label className="label">Category</label>
              <input className="field" value={form.category} onChange={(e) => set('category', e.target.value)} placeholder="e.g. Friend, Family, Mentor" maxLength={40} />
            </div>
            <div>
              <label className="label">Gender (optional)</label>
              <select className="field" value={form.gender} onChange={(e) => set('gender', e.target.value)}>
                <option value="">— Not specified —</option>
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Relationship (optional)</label>
              <select
                className="field"
                value={isCustomRel ? 'custom' : form.relationship}
                onChange={(e) => {
                  if (e.target.value === 'custom') set('relationship', '');
                  else set('relationship', e.target.value);
                }}
              >
                <option value="">— None —</option>
                {RELATIONSHIP_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.options.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </optgroup>
                ))}
                <option value="custom">Custom relationship…</option>
              </select>
            </div>
            {isCustomRel && (
              <div>
                <label className="label">Custom relationship</label>
                <input className="field" value={form.relationship} onChange={(e) => set('relationship', e.target.value)} placeholder="e.g. Gym buddy" maxLength={60} />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="label">Tagline</label>
              <input className="field" value={form.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="A short, catchy line" maxLength={160} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Short description</label>
              <textarea className="field min-h-[80px]" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="One or two sentences describing the character" maxLength={1000} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Greeting (first words spoken on a call)</label>
              <input className="field" value={form.greeting} onChange={(e) => set('greeting', e.target.value)} placeholder="e.g. Hey! It's so good to hear from you." maxLength={600} />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-3">
            <Toggle label="Favourite" checked={form.isFavorite} onChange={(v) => set('isFavorite', v)} />
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-4 text-base font-semibold text-white">Avatar</h2>
          <div className="flex items-center gap-5">
            <Avatar name={form.name} src={form.avatarUrl} color={form.avatarColor} size="xl" />
            <div className="flex-1">
              <label className="btn-secondary cursor-pointer">
                {uploading ? <Spinner className="h-4 w-4" /> : 'Upload image'}
                <input type="file" accept="image/*" className="hidden" onChange={handleAvatarChange} />
              </label>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="label !mb-0">Or pick a colour:</span>
                {COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => set('avatarColor', c)}
                    className={`h-7 w-7 rounded-full transition ${form.avatarColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-ink-900' : ''}`}
                    style={{ background: c }}
                    aria-label={`Color ${c}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="card p-6">
          <h2 className="mb-1 text-base font-semibold text-white">Personality & Background</h2>
          <p className="mb-4 text-xs text-slate-500">
            Up to {MAX_PERSONALITY_WORDS.toLocaleString()} words total across all fields. Nothing is silently truncated.
          </p>
          <div className="space-y-5">
            {FIELD_DEFS.map((f) => (
              <div key={f.key}>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="label !mb-0">{f.label}</label>
                  <span className="text-[11px] text-slate-600">{countWords(form[f.key]).toLocaleString()} words</span>
                </div>
                <p className="mb-1.5 text-xs text-slate-500">{f.hint}</p>
                <textarea
                  className="field min-h-[120px] font-mono text-[13px]"
                  value={form[f.key]}
                  onChange={(e) => set(f.key, e.target.value)}
                  placeholder={`Describe ${f.label.toLowerCase()}…`}
                />
              </div>
            ))}
          </div>

          <div className={`mt-4 flex items-center gap-2 text-sm ${wordCount > MAX_PERSONALITY_WORDS ? 'text-rose-400' : 'text-slate-400'}`}>
            <span>Total: {wordCount.toLocaleString()} / {MAX_PERSONALITY_WORDS.toLocaleString()} words</span>
            {wordCount > MAX_PERSONALITY_WORDS && <span>— over the limit</span>}
          </div>
        </section>

        <section className="card p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">Voice</h2>
              <p className="text-xs text-slate-500">Assign a cloned or premade voice to this character.</p>
            </div>
            <div className="flex items-center gap-3">
              <button className="btn-secondary !px-3 !py-2 text-xs" onClick={() => setShowLibrary(true)}>
                Browse premade voices
              </button>
              <Link to="/voice-studio" className="text-sm text-brand-300 hover:text-brand-200">Voice Studio</Link>
            </div>
          </div>

          {form.premadeVoiceId && (
            <div className="mb-3 flex items-center gap-3 rounded-xl border border-brand-500 bg-brand-500/10 p-3">
              <span className="text-xl">🔊</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-white">{form.premadeVoiceName || 'Premade voice'}</p>
                <p className="text-xs text-slate-500">Premade voice (no cloning needed)</p>
              </div>
              <button className="btn-secondary !px-3 !py-1.5 text-xs" onClick={() => removePremadeVoice()}>
                Remove
              </button>
            </div>
          )}

          {voices.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {voices.map((v) => {
                const selected = currentVoiceId === v.id || idOf(form.voice) === v.id;
                return (
                  <button
                    key={v.id}
                    onClick={() => assignVoice(v)}
                    className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                      selected ? 'border-brand-500 bg-brand-500/10' : 'border-white/10 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xl">🎙️</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{v.name}</p>
                      <p className="text-xs text-slate-500">{Math.round(v.sourceDurationSec)}s sample</p>
                    </div>
                    {selected && <span className="text-xs font-semibold text-brand-300">Assigned</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            !form.premadeVoiceId && (
              <p className="text-sm text-slate-500">
                No cloned voices yet. Clone a voice in the Voice Studio or browse premade voices.
              </p>
            )
          )}
        </section>
      </div>

      <div className="mt-8 flex justify-end">
        <button className="btn-primary" onClick={handleSave} disabled={saving || uploading}>
          {(saving || uploading) ? <Spinner className="h-4 w-4" /> : isEdit ? 'Save changes' : 'Create character'}
        </button>
      </div>

      <PremadeVoiceModal
        open={showLibrary}
        onClose={() => setShowLibrary(false)}
        voices={libraryVoices}
        selectedId={form.premadeVoiceId}
        onSelect={assignPremadeVoice}
      />
    </div>
  );

  async function assignVoice(voice) {
    if (!form.id) {
      toast.info('Save the character first, then assign a voice');
      return;
    }
    try {
      await api(`/api/characters/${form.id}/voice`, { method: 'PUT', body: { voiceId: voice.id } });
      setForm((f) => ({ ...f, voice: voice, premadeVoiceId: '', premadeVoiceName: '' }));
      toast.success(`Assigned "${voice.name}" to ${form.name}`);
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function assignPremadeVoice(voice) {
    if (!form.id) {
      toast.info('Save the character first, then assign a voice');
      setShowLibrary(false);
      return;
    }
    try {
      await api(`/api/characters/${form.id}/premade-voice`, {
        method: 'PUT',
        body: { providerVoiceId: voice.id, name: voice.name },
      });
      setForm((f) => ({ ...f, premadeVoiceId: voice.id, premadeVoiceName: voice.name, voice: null }));
      setShowLibrary(false);
      toast.success(`Assigned premade voice "${voice.name}" to ${form.name}`);
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function removePremadeVoice() {
    if (!form.id) {
      setForm((f) => ({ ...f, premadeVoiceId: '', premadeVoiceName: '' }));
      return;
    }
    try {
      await api(`/api/characters/${form.id}/premade-voice`, { method: 'DELETE' });
      setForm((f) => ({ ...f, premadeVoiceId: '', premadeVoiceName: '' }));
      toast.success('Premade voice removed');
    } catch (e) {
      toast.error(e.message);
    }
  }
}

function Toggle({ label, checked, onChange }) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition ${
        checked ? 'border-brand-500/50 bg-brand-500/10 text-brand-200' : 'border-white/10 text-slate-400'
      }`}
    >
      <span className={`relative h-4 w-7 rounded-full transition ${checked ? 'bg-brand-500' : 'bg-white/10'}`}>
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition ${checked ? 'left-3.5' : 'left-0.5'}`}
        />
      </span>
      {label}
    </button>
  );
}

function PremadeVoiceModal({ open, onClose, voices, selectedId, onSelect }) {
  const toast = useToast();
  const [query, setQuery] = useState('');

  const filtered = voices.filter((v) =>
    (v.name || '').toLowerCase().includes(query.toLowerCase())
  );

  return (
    <Modal open={open} onClose={onClose} title="Premade voices" size="lg">
      <p className="mb-3 text-sm text-slate-400">
        Pick from voices available in your ElevenLabs account. No cloning required.
      </p>
      <input
        className="field mb-4"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search voices…"
      />

      {voices.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No premade voices found. Make sure your ElevenLabs API key is set and you have access to voice library.
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {filtered.map((v) => (
            <div
              key={v.id}
              className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                selectedId === v.id ? 'border-brand-500 bg-brand-500/10' : 'border-white/10 hover:border-white/20'
              }`}
            >
              <span className="text-xl">🔊</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-white">{v.name}</p>
                <p className="truncate text-xs text-slate-500">{v.category}</p>
              </div>
              <PremadeVoicePreview voice={v} toast={toast} />
              <button
                className="btn-secondary !px-3 !py-1.5 text-xs"
                onClick={() => onSelect(v)}
              >
                {selectedId === v.id ? 'Assigned' : 'Use voice'}
              </button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function PremadeVoicePreview({ voice, toast }) {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);

  useEffect(() => () => {
    if (audioRef.current) audioRef.current.pause();
  }, []);

  async function handlePreview() {
    if (playing) {
      audioRef.current?.pause();
      setPlaying(false);
      return;
    }
    try {
      setPlaying(true);
      const url = voice.previewUrl || '';
      let src = url;
      if (!src) {
        const { blob } = await apiBlob('/api/voices/preview', {
          method: 'POST',
          body: { providerVoiceId: voice.id, text: 'Hello! This is a preview of my voice.' },
        });
        src = URL.createObjectURL(blob);
      }
      const audio = new Audio(src);
      audioRef.current = audio;
      audio.onended = () => setPlaying(false);
      audio.onerror = () => setPlaying(false);
      audio.play();
    } catch (e) {
      setPlaying(false);
      toast.error(e.message);
    }
  }

  return (
    <button className="btn-secondary !px-3 !py-1.5 text-xs" onClick={handlePreview}>
      {playing ? 'Stop' : 'Preview'}
    </button>
  );
}
