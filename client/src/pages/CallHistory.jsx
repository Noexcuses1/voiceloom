import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { Modal } from '../components/ui/Modal';
import { EmptyState } from '../components/ui/EmptyState';
import { FullPageLoader } from '../components/ui/Spinner';
import { formatDateTime, formatDuration, withIds } from '../lib/utils';

const STATUS_META = {
  completed: { label: 'Completed', cls: 'text-emerald-300 border-emerald-500/30' },
  aborted: { label: 'Aborted', cls: 'text-amber-300 border-amber-500/30' },
  'in-progress': { label: 'In progress', cls: 'text-sky-300 border-sky-500/30' },
  failed: { label: 'Failed', cls: 'text-rose-300 border-rose-500/30' },
};

export function CallHistory() {
  const toast = useToast();
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);

  async function load() {
    const { calls } = await api('/api/calls');
    setCalls(withIds(calls));
  }

  useEffect(() => {
    load()
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDelete(call) {
    if (!window.confirm('Delete this call record?')) return;
    try {
      await api(`/api/calls/${call.id}`, { method: 'DELETE' });
      await load();
      toast.success('Call deleted');
      if (selected?.id === call.id) setSelected(null);
    } catch (e) {
      toast.error(e.message);
    }
  }

  if (loading) return <FullPageLoader />;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-white">Call History</h1>
        <p className="mt-1 text-sm text-slate-400">Review and manage your past conversations.</p>
      </header>

      {calls.length ? (
        <div className="space-y-3">
          {calls.map((c) => {
            const meta = STATUS_META[c.status] || STATUS_META.failed;
            return (
              <div key={c.id || c._id} className="card flex flex-wrap items-center gap-4 p-4">
                <Avatar name={c.character?.name} src={c.character?.avatarUrl} color={c.character?.avatarColor} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-white">{c.character?.name || 'Unknown character'}</p>
                  <p className="text-xs text-slate-500">{formatDateTime(c.startedAt)}</p>
                </div>
                <div className="text-sm text-slate-400">{formatDuration(c.durationSeconds)}</div>
                <span className={`chip !border ${meta.cls}`}>{meta.label}</span>
                <div className="flex gap-2">
                  <button className="btn-secondary !px-3 !py-2" onClick={() => setSelected(c)}>
                    Transcript
                  </button>
                  <button className="btn-secondary !px-3 !py-2 !text-rose-300" onClick={() => handleDelete(c)}>
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState icon="📞" title="No calls yet" description="Start a call with one of your characters." />
      )}

      <Modal open={!!selected} onClose={() => setSelected(null)} title={`Transcript — ${selected?.character?.name || ''}`} size="xl">
        {selected?.transcript?.length ? (
          <div className="space-y-3">
            {selected.transcript.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                    t.role === 'user' ? 'bg-brand-600 text-white' : 'bg-white/[0.06] text-slate-200'
                  }`}
                >
                  {t.content || <span className="italic opacity-50">(no text)</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-slate-500">No transcript was captured for this call.</p>
        )}
      </Modal>
    </div>
  );
}
