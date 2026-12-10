import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { FullPageLoader, Spinner } from '../components/ui/Spinner';
import { withIds, idOf } from '../lib/utils';
import { GROUP_SUGGESTIONS } from '../lib/constants';

export function Groups() {
  const toast = useToast();
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [startingId, setStartingId] = useState(null);
  const [deepseekReady, setDeepseekReady] = useState(true);

  async function load() {
    const { groups } = await api('/api/groups');
    setGroups(withIds(groups));
  }

  useEffect(() => {
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));

    api('/api/config')
      .then((cfg) => setDeepseekReady(Boolean(cfg?.providers?.deepseek)))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function startConversation(group) {
    if (!group.memberCount) {
      toast.info('Add characters to this group first');
      return;
    }
    setStartingId(group.id);
    try {
      const { conversation } = await api('/api/group-conversations', {
        method: 'POST',
        body: { groupId: group.id },
      });
      navigate(`/groups/${group.id}/conversation/${conversation.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setStartingId(null);
    }
  }

  if (loading) return <FullPageLoader label="Loading groups…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">AI Social Circles</h1>
          <p className="mt-1 text-sm text-slate-400">
            Bring your characters together into groups — family, friends, colleagues, anything.
          </p>
        </div>
        <button className="btn-primary" onClick={() => setShowCreate(true)}>
          <span className="text-lg leading-none">+</span> Create group
        </button>
      </header>

      {!deepseekReady && (
        <div className="mb-5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Group conversations use <strong>DeepSeek</strong> as the AI brain. Set{' '}
          <code className="rounded bg-black/30 px-1">DEEPSEEK_API_KEY</code> on the server to enable
          multi-character group chats. Individual calls are unaffected.
        </div>
      )}

      {groups.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <div key={g.id} className="card group relative flex flex-col p-5 transition hover:border-white/15">
              <div className="flex items-start justify-between">
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl text-xl font-bold text-white"
                  style={{ background: g.avatarColor || '#6366f1' }}
                >
                  {(g.name?.[0] || 'G').toUpperCase()}
                </div>
                <span className="chip">{g.memberCount} member{g.memberCount === 1 ? '' : 's'}</span>
              </div>

              <h3 className="mt-4 text-lg font-semibold text-white">{g.name}</h3>
              {g.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{g.description}</p>}

              <div className="mt-3 flex -space-x-2">
                {(g.members || []).slice(0, 5).map((m) => (
                  <Avatar key={idOf(m)} name={m.name} src={m.avatarUrl} color={m.avatarColor} size="xs" />
                ))}
                {(g.members || []).length > 5 && (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-700 text-xs text-slate-300">
                    +{(g.members || []).length - 5}
                  </div>
                )}
              </div>

              <div className="mt-5 flex gap-2">
                <button
                  className="btn-primary flex-1 !py-2.5"
                  onClick={() => startConversation(g)}
                  disabled={startingId === g.id || !g.memberCount}
                >
                  {startingId === g.id ? <Spinner className="h-4 w-4" /> : 'Start group chat'}
                </button>
                <Link to={`/groups/${g.id}`} className="btn-secondary !py-2.5">
                  Manage
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="👥"
          title="No groups yet"
          description="Create a group and add characters to start group conversations."
          action={
            <button className="btn-primary" onClick={() => setShowCreate(true)}>
              Create your first group
            </button>
          }
        />
      )}

      <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold text-white">Quick-start group ideas</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {GROUP_SUGGESTIONS.map((s) => (
            <Link
              key={s.name}
              to="/groups"
              onClick={(e) => {
                e.preventDefault();
                setShowCreate(true);
              }}
              className="card flex items-center gap-3 p-4 transition hover:border-white/15"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full text-xl" style={{ background: `${s.color}22` }}>
                {s.emoji}
              </div>
              <div className="flex-1">
                <p className="font-medium text-white">{s.name}</p>
                <p className="text-xs text-slate-500">Create this group</p>
              </div>
              <span className="text-slate-500">+</span>
            </Link>
          ))}
        </div>
      </section>

      <CreateGroupModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={(group) => {
          setShowCreate(false);
          load().catch((e) => toast.error(e.message));
          navigate(`/groups/${group.id}`);
        }}
      />
    </div>
  );
}

function CreateGroupModal({ open, onClose, onCreated }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!name.trim()) return toast.error('Group name is required');
    setSaving(true);
    try {
      const { group } = await api('/api/groups', {
        method: 'POST',
        body: { name: name.trim(), description: description.trim() },
      });
      onCreated(group);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create group"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={handleSubmit} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : 'Create group'}
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label">Group name *</label>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. My Friends" maxLength={60} autoFocus />
        </div>
        <div>
          <label className="label">Description (optional)</label>
          <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What is this group about?" maxLength={200} />
        </div>
      </form>
    </Modal>
  );
}
