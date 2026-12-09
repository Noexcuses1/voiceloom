import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useToast } from '../components/ui/Toast';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { FullPageLoader } from '../components/ui/Spinner';
import { FAMILY_SUGGESTIONS } from '../lib/constants';
import { withIds } from '../lib/utils';

export function Family() {
  const toast = useToast();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/api/characters?family=true')
      .then(({ characters }) => setMembers(withIds(characters)))
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, []);

  const missing = FAMILY_SUGGESTIONS.filter(
    (s) => !members.some((m) => m.name.toLowerCase() === s.name.toLowerCase())
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-white">AI Family</h1>
        <p className="mt-1 text-sm text-slate-400">
          Build a whole cast of characters, each with its own personality, voice and memory.
        </p>
      </header>

      {loading ? (
        <FullPageLoader />
      ) : members.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((m) => (
            <div key={m.id || m._id} className="card group relative overflow-hidden p-6 text-center transition hover:border-white/15">
              <div className="absolute inset-0 bg-gradient-to-b from-transparent to-brand-500/[0.06] opacity-0 transition group-hover:opacity-100" />
              <div className="relative">
                <Avatar name={m.name} src={m.avatarUrl} color={m.avatarColor} size="2xl" className="mx-auto" />
                <h3 className="mt-4 text-lg font-semibold text-white">{m.name}</h3>
                <p className="mt-0.5 text-sm text-slate-400">{m.tagline || m.category || 'Family member'}</p>
                {m.voice && <p className="mt-2 chip">🎙️ Voiced</p>}
                <div className="mt-5 flex gap-2">
                  <Link to={`/call/${m.id || m._id}`} className="btn-primary flex-1 !py-2.5">
                    Call
                  </Link>
                  <Link to={`/characters/${m.id || m._id}/edit`} className="btn-secondary !py-2.5">
                    Edit
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="👨‍👩‍👧‍👦"
          title="No family members yet"
          description="Create characters and mark them as part of your AI Family."
          action={
            <Link to="/characters/new" className="btn-primary">
              Create a character
            </Link>
          }
        />
      )}

      {missing.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold text-white">Ideas for your family</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {missing.map((s) => (
              <Link
                key={s.name}
                to="/characters/new"
                state={{ prefill: { name: s.name, inFamily: true, avatarColor: s.color } }}
                className="card flex items-center gap-3 p-4 transition hover:border-white/15"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full text-xl" style={{ background: `${s.color}22` }}>
                  {s.emoji}
                </div>
                <div className="flex-1">
                  <p className="font-medium text-white">Add {s.name}</p>
                  <p className="text-xs text-slate-500">Create this family member</p>
                </div>
                <span className="text-slate-500">+</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
