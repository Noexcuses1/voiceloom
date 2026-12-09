import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { CharacterCard } from '../components/characters/CharacterCard';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { FullPageLoader } from '../components/ui/Spinner';

const TABS = [
  { key: 'active', label: 'Active' },
  { key: 'family', label: 'Family' },
  { key: 'archived', label: 'Archived' },
];

export function Characters() {
  const toast = useToast();
  const [characters, setCharacters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('active');
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    const q = tab === 'archived' ? 'archived=true' : tab === 'family' ? 'family=true' : 'archived=false';
    const { characters } = await api(`/api/characters?${q}`);
    setCharacters(characters);
  }

  useEffect(() => {
    setLoading(true);
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  async function mutate(fn, successMsg) {
    try {
      await fn();
      await load();
      toast.success(successMsg);
    } catch (e) {
      toast.error(e.message);
    }
  }

  const onArchive = (c) =>
    mutate(() => api(`/api/characters/${c.id}/archive`, { method: 'POST' }), c.isArchived ? 'Character restored' : 'Character archived');

  const onDuplicate = (c) =>
    mutate(() => api(`/api/characters/${c.id}/duplicate`, { method: 'POST' }), 'Character duplicated');

  const onFavorite = (c) =>
    mutate(() => api(`/api/characters/${c.id}/favorite`, { method: 'POST' }), c.isFavorite ? 'Removed from favourites' : 'Added to favourites');

  async function confirmDelete() {
    setDeleting(true);
    try {
      await api(`/api/characters/${toDelete.id}`, { method: 'DELETE' });
      await load();
      toast.success('Character deleted');
      setToDelete(null);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">My Characters</h1>
          <p className="mt-1 text-sm text-slate-400">Create and manage your AI characters.</p>
        </div>
        <Link to="/characters/new" className="btn-primary">
          <span className="text-lg leading-none">+</span> New character
        </Link>
      </header>

      <div className="mb-5 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              tab === t.key ? 'bg-brand-600 text-white' : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <FullPageLoader />
      ) : characters.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {characters.map((c) => (
            <CharacterCard
              key={c.id || c._id}
              character={{ ...c, id: c.id || c._id }}
              onArchive={onArchive}
              onDuplicate={onDuplicate}
              onFavorite={onFavorite}
              onDelete={setToDelete}
            />
          ))}
        </div>
      ) : (
        <EmptyState
          icon="🎭"
          title={tab === 'archived' ? 'No archived characters' : tab === 'family' ? 'No family members yet' : 'No characters yet'}
          description={
            tab === 'archived'
              ? 'Archived characters appear here.'
              : 'Create your first AI character to start talking.'
          }
          action={
            tab !== 'archived' && (
              <Link to="/characters/new" className="btn-primary">
                Create a character
              </Link>
            )
          }
        />
      )}

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title="Delete character"
        footer={
          <>
            <button className="btn-secondary" onClick={() => setToDelete(null)}>
              Cancel
            </button>
            <button className="btn-danger" onClick={confirmDelete} disabled={deleting}>
              Delete
            </button>
          </>
        }
      >
        <p className="text-sm text-slate-300">
          Delete <span className="font-semibold text-white">{toDelete?.name}</span>? This permanently removes the
          character and its call history. Its cloned voice will be unassigned but not deleted.
        </p>
      </Modal>
    </div>
  );
}
