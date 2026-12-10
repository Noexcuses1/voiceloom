import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { FullPageLoader, Spinner } from '../components/ui/Spinner';
import { withIds, idOf } from '../lib/utils';

export function GroupDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [group, setGroup] = useState(null);
  const [allCharacters, setAllCharacters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showStart, setShowStart] = useState(false);
  const [conversations, setConversations] = useState([]);
  const [starting, setStarting] = useState(false);

  async function load() {
    const [{ group }, { characters }, { conversations }] = await Promise.all([
      api(`/api/groups/${id}`),
      api('/api/characters?archived=false'),
      api(`/api/group-conversations?groupId=${id}`),
    ]);
    setGroup(withIds([group])[0]);
    setAllCharacters(withIds(characters));
    setConversations(withIds(conversations));
  }

  useEffect(() => {
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const members = useMemo(() => (group?.members || []).map((m) => ({ ...m, id: idOf(m) })), [group]);

  async function mutate(fn, msg) {
    try {
      const { group: updated } = await fn();
      setGroup(withIds([updated])[0]);
      toast.success(msg);
    } catch (e) {
      toast.error(e.message);
    }
  }

  const removeMember = (memberId) =>
    mutate(() => api(`/api/groups/${id}/members/${memberId}`, { method: 'DELETE' }), 'Removed from group');

  const move = (memberId, dir) => {
    const ids = members.map((m) => m.id);
    const idx = ids.indexOf(memberId);
    const swap = idx + dir;
    if (swap < 0 || swap >= ids.length) return;
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    mutate(
      () => api(`/api/groups/${id}/members/reorder`, { method: 'PUT', body: { memberIds: ids } }),
      'Order updated'
    );
  };

  async function addMembers(characterIds) {
    try {
      const { group: updated } = await api(`/api/groups/${id}/members`, {
        method: 'POST',
        body: { characterIds },
      });
      setGroup(withIds([updated])[0]);
      setShowAdd(false);
      toast.success('Characters added');
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function startConversation(characterIds) {
    setStarting(true);
    try {
      const { conversation } = await api('/api/group-conversations', {
        method: 'POST',
        body: { groupId: id, characterIds },
      });
      navigate(`/groups/${id}/conversation/${conversation.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setStarting(false);
    }
  }

  async function deleteGroup() {
    if (!window.confirm(`Delete group "${group.name}"? The characters themselves will not be deleted.`)) return;
    try {
      await api(`/api/groups/${id}`, { method: 'DELETE' });
      toast.success('Group deleted');
      navigate('/groups');
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (loading) return <FullPageLoader label="Loading group…" />;
  if (!group) return <EmptyState icon="👥" title="Group not found" action={<Link to="/groups" className="btn-secondary">Back to groups</Link>} />;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl text-2xl font-bold text-white"
            style={{ background: group.avatarColor || '#6366f1' }}
          >
            {(group.name?.[0] || 'G').toUpperCase()}
          </div>
          <div>
            <Link to="/groups" className="text-sm text-slate-500 hover:text-slate-300">← Groups</Link>
            <h1 className="text-2xl font-bold text-white">{group.name}</h1>
            <p className="text-sm text-slate-400">{group.description || `${members.length} member${members.length === 1 ? '' : 's'}`}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn-secondary" onClick={() => setShowEdit(true)}>Edit</button>
          <button className="btn-secondary !text-rose-300" onClick={deleteGroup}>Delete</button>
        </div>
      </header>

      <div className="mb-6 flex flex-wrap gap-2">
        <button className="btn-primary" onClick={() => setShowStart(true)} disabled={!members.length}>
          <span className="text-lg leading-none">💬</span> Start group conversation
        </button>
        <button className="btn-secondary" onClick={() => setShowAdd(true)}>
          <span className="text-lg leading-none">+</span> Add characters
        </button>
      </div>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-white">Members</h2>
        {members.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {members.map((m, i) => (
              <div key={m.id} className="card flex items-center gap-3 p-4">
                <Avatar name={m.name} src={m.avatarUrl} color={m.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-white">{m.name}</p>
                    {m.relationship && <span className="chip">{m.relationship}</span>}
                    {m.gender && <span className="chip">{m.gender}</span>}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {m.voice ? `🎙️ ${m.voice.name || 'Voiced'}` : m.premadeVoiceName ? `🔊 ${m.premadeVoiceName}` : 'No voice assigned'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <button className="text-slate-500 hover:text-white disabled:opacity-30" onClick={() => move(m.id, -1)} disabled={i === 0} title="Move up">▲</button>
                  <button className="text-slate-500 hover:text-white disabled:opacity-30" onClick={() => move(m.id, 1)} disabled={i === members.length - 1} title="Move down">▼</button>
                </div>
                <div className="flex gap-1">
                  <Link to={`/characters/${m.id}/edit`} className="btn-secondary !px-3 !py-1.5 text-xs">Edit</Link>
                  <button className="btn-secondary !px-3 !py-1.5 text-xs !text-rose-300" onClick={() => removeMember(m.id)}>Remove</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="🫥"
            title="No members yet"
            description="Add characters to this group to get started."
            action={<button className="btn-primary" onClick={() => setShowAdd(true)}>Add characters</button>}
          />
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-white">Past group conversations</h2>
        {conversations.length ? (
          <div className="space-y-2">
            {conversations.map((c) => (
              <Link
                key={c.id}
                to={`/groups/${id}/conversation/${c.id}`}
                className="card flex items-center gap-3 p-4 transition hover:border-white/15"
              >
                <span className="text-xl">💬</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-white">{c.title}</p>
                  <p className="text-xs text-slate-500">
                    {c.participantCount} participant{c.participantCount === 1 ? '' : 's'} · {c.messageCount} message{c.messageCount === 1 ? '' : 's'}
                  </p>
                </div>
                {c.status === 'active' ? <span className="chip !border-emerald-500/30 !text-emerald-300">Active</span> : <span className="chip">Ended</span>}
              </Link>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No conversations started yet.</p>
        )}
      </section>

      <AddMembersModal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        characters={allCharacters}
        existing={members.map((m) => m.id)}
        onAdd={addMembers}
      />

      <EditGroupModal
        open={showEdit}
        onClose={() => setShowEdit(false)}
        group={group}
        onSaved={(updated) => {
          setGroup(withIds([updated])[0]);
          setShowEdit(false);
          toast.success('Group updated');
        }}
      />

      <StartConversationModal
        open={showStart}
        onClose={() => setShowStart(false)}
        members={members}
        starting={starting}
        onStart={startConversation}
      />
    </div>
  );
}

function AddMembersModal({ open, onClose, characters, existing, onAdd }) {
  const [selected, setSelected] = useState([]);

  const available = characters.filter((c) => !existing.includes(c.id));

  function toggle(id) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add characters"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => onAdd(selected)} disabled={!selected.length}>
            Add {selected.length ? `(${selected.length})` : ''}
          </button>
        </>
      }
    >
      {available.length ? (
        <div className="max-h-[55vh] space-y-2 overflow-y-auto">
          {available.map((c) => (
            <button
              key={c.id}
              onClick={() => toggle(c.id)}
              className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                selected.includes(c.id) ? 'border-brand-500 bg-brand-500/10' : 'border-white/10 hover:border-white/20'
              }`}
            >
              <Avatar name={c.name} src={c.avatarUrl} color={c.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-white">{c.name}</p>
                <p className="truncate text-xs text-slate-500">{c.relationship || c.category || 'Character'}</p>
              </div>
              {selected.includes(c.id) && <span className="text-brand-300">✓</span>}
            </button>
          ))}
        </div>
      ) : (
        <p className="py-6 text-center text-sm text-slate-500">All of your characters are already in this group.</p>
      )}
    </Modal>
  );
}

function EditGroupModal({ open, onClose, group, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && group) {
      setName(group.name || '');
      setDescription(group.description || '');
    }
  }, [open, group]);

  async function save() {
    if (!name.trim()) return toast.error('Group name is required');
    setSaving(true);
    try {
      const { group: updated } = await api(`/api/groups/${group.id}`, {
        method: 'PUT',
        body: { name: name.trim(), description: description.trim() },
      });
      onSaved(updated);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit group"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={saving}>
            {saving ? <Spinner className="h-4 w-4" /> : 'Save'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="label">Group name *</label>
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </div>
        <div>
          <label className="label">Description</label>
          <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} />
        </div>
      </div>
    </Modal>
  );
}

function StartConversationModal({ open, onClose, members, starting, onStart }) {
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    if (open) setSelected(members.map((m) => m.id));
  }, [open, members]);

  function toggle(id) {
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start group conversation"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={() => onStart(selected)} disabled={starting || !selected.length}>
            {starting ? <Spinner className="h-4 w-4" /> : 'Start conversation'}
          </button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-400">Choose who joins this conversation.</p>
      <div className="space-y-2">
        {members.map((m) => (
          <button
            key={m.id}
            onClick={() => toggle(m.id)}
            className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
              selected.includes(m.id) ? 'border-brand-500 bg-brand-500/10' : 'border-white/10 hover:border-white/20'
            }`}
          >
            <Avatar name={m.name} src={m.avatarUrl} color={m.avatarColor} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-white">{m.name}</p>
              <p className="truncate text-xs text-slate-500">{m.relationship || 'Participant'}</p>
            </div>
            {selected.includes(m.id) && <span className="text-brand-300">✓</span>}
          </button>
        ))}
      </div>
    </Modal>
  );
}
