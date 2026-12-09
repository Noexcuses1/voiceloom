import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { FullPageLoader } from '../components/ui/Spinner';
import { timeAgo, withIds } from '../lib/utils';

const TYPES = [
  { value: 'custom', label: 'Custom' },
  { value: 'fact', label: 'Fact' },
  { value: 'preference', label: 'Preference' },
  { value: 'event', label: 'Event' },
  { value: 'summary', label: 'Summary' },
];

export function Memories() {
  const toast = useToast();
  const [memories, setMemories] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [characterId, setCharacterId] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);

  async function load() {
    const q = characterId ? `?characterId=${characterId}` : '';
    const [{ memories }, { characters }] = await Promise.all([
      api(`/api/memories${q}`),
      api('/api/characters?archived=false'),
    ]);
    setMemories(withIds(memories));
    setCharacters(withIds(characters));
  }

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId]);

  async function handleDelete(m) {
    if (!window.confirm('Delete this memory?')) return;
    try {
      await api(`/api/memories/${m.id}`, { method: 'DELETE' });
      await load();
      toast.success('Memory deleted');
    } catch (e) {
      toast.error(e.message);
    }
  }

  const charName = (id) => characters.find((c) => (c.id || c._id) === id)?.name;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Memories</h1>
          <p className="mt-1 text-sm text-slate-400">Long-term memories each character keeps about you.</p>
        </div>
        <div className="flex items-center gap-3">
          <select className="field !w-auto" value={characterId} onChange={(e) => setCharacterId(e.target.value)}>
            <option value="">All characters</option>
            {characters.map((c) => (
              <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
            ))}
          </select>
          <button className="btn-primary" onClick={() => setEditing({ isNew: true })} disabled={!characters.length}>
            + Add memory
          </button>
        </div>
      </header>

      {loading ? (
        <FullPageLoader />
      ) : memories.length ? (
        <div className="space-y-3">
          {memories.map((m) => (
            <div key={m.id} className="card flex flex-wrap items-start gap-3 p-4">
              <Avatar name={m.character?.name} src={m.character?.avatarUrl} color={m.character?.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-white">{m.character?.name || charName(m.character)}</span>
                  <span className="chip">{TYPES.find((t) => t.value === m.type)?.label || m.type}</span>
                  {m.source === 'call' && <span className="chip">from call</span>}
                </div>
                <p className="mt-1.5 text-sm text-slate-300">{m.content}</p>
                <p className="mt-1 text-xs text-slate-500">{timeAgo(m.createdAt)}</p>
              </div>
              <div className="flex gap-2">
                <button className="btn-secondary !px-3 !py-1.5 text-xs" onClick={() => setEditing(m)}>
                  Edit
                </button>
                <button className="btn-secondary !px-3 !py-1.5 text-xs !text-rose-300" onClick={() => handleDelete(m)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="🧠"
          title="No memories yet"
          description="Memories are captured from calls or added manually, so characters remember details about you."
          action={
            <button className="btn-primary" onClick={() => setEditing({ isNew: true })} disabled={!characters.length}>
              Add a memory
            </button>
          }
        />
      )}

      {characters.length === 0 && !loading && (
        <p className="mt-4 text-center text-sm text-slate-500">
          Create a character first, then you can add memories for them.
        </p>
      )}

      <MemoryModal
        editing={editing}
        characters={characters}
        defaultCharacterId={characterId}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          load().catch((e) => toast.error(e.message));
        }}
      />
    </div>
  );
}

function MemoryModal({ editing, characters, defaultCharacterId, onClose, onSaved }) {
  const toast = useToast();
  const [characterId, setCharacterId] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState('custom');
  const [importance, setImportance] = useState(0.5);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!editing) return;
    if (editing.isNew) {
      setCharacterId(defaultCharacterId || (characters[0] && (characters[0].id || characters[0]._id)) || '');
      setContent('');
      setType('custom');
      setImportance(0.5);
    } else {
      setCharacterId(typeof editing.character === 'object' ? editing.character?._id || editing.character?.id : editing.character);
      setContent(editing.content);
      setType(editing.type);
      setImportance(editing.importance ?? 0.5);
    }
  }, [editing, defaultCharacterId, characters]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!characterId) return toast.error('Choose a character');
    if (!content.trim()) return toast.error('Content is required');

    setSaving(true);
    try {
      const body = { characterId, content: content.trim(), type, importance: Number(importance) };
      if (editing.isNew) await api('/api/memories', { method: 'POST', body });
      else await api(`/api/memories/${editing.id}`, { method: 'PUT', body });
      onSaved();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!editing}
      onClose={onClose}
      title={editing?.isNew ? 'Add memory' : 'Edit memory'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={handleSubmit} disabled={saving}>
            {editing?.isNew ? 'Add' : 'Save'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label">Character</label>
          <select className="field" value={characterId} onChange={(e) => setCharacterId(e.target.value)}>
            {characters.map((c) => (
              <option key={c.id || c._id} value={c.id || c._id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label">Memory</label>
          <textarea
            className="field min-h-[100px]"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="e.g. The user's favourite movie is Inception."
            maxLength={4000}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">Type</label>
            <select className="field" value={type} onChange={(e) => setType(e.target.value)}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Importance: {Math.round(importance * 100)}%</label>
            <input type="range" min="0" max="1" step="0.05" value={importance} onChange={(e) => setImportance(e.target.value)} className="w-full accent-brand-500" />
          </div>
        </div>
      </div>
    </Modal>
  );
}
