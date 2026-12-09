import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { Avatar } from '../components/ui/Avatar';
import { EmptyState } from '../components/ui/EmptyState';
import { FullPageLoader } from '../components/ui/Spinner';
import { formatDuration, timeAgo, idOf, withIds } from '../lib/utils';

export function Dashboard() {
  const { user } = useAuthStore();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/dashboard')
      .then((d) =>
        setData({
          ...d,
          favorites: withIds(d.favorites),
          recentCharacters: withIds(d.recentCharacters),
        })
      )
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <FullPageLoader label="Loading dashboard…" />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white">Welcome back, {user?.username}</h1>
        <p className="mt-1 text-sm text-slate-400">
          Talk to the characters you've brought to life.
        </p>
      </header>

      {error && <div className="mb-4 text-sm text-rose-300">{error}</div>}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Characters" value={data?.stats.totalCharacters ?? 0} to="/characters" emoji="🧑‍🎤" />
        <StatCard label="Calls" value={data?.stats.totalCalls ?? 0} to="/call-history" emoji="📞" />
        <StatCard label="Conversations" value={data?.stats.totalConversations ?? 0} to="/call-history" emoji="💬" />
        <StatCard label="Memories" value={data?.stats.totalMemories ?? 0} to="/memories" emoji="🧠" />
        <StatCard label="Voices" value={data?.stats.totalVoices ?? 0} to="/voice-studio" emoji="🎙️" />
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/characters/new" className="btn-primary">
          <span className="text-lg leading-none">+</span> Create character
        </Link>
        {data?.recentCharacters?.length > 0 && (
          <Link to={`/call/${idOf(data.recentCharacters[0])}`} className="btn-secondary">
            Quick-start call
          </Link>
        )}
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-2">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Favourite characters</h2>
            <Link to="/characters" className="text-sm text-brand-300 hover:text-brand-200">
              View all
            </Link>
          </div>
          {data?.favorites?.length ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {data.favorites.map((c) => (
                <Link
                  key={c.id || c._id}
                  to={`/call/${c.id || c._id}`}
                  className="card flex items-center gap-3 p-4 transition hover:border-white/15"
                >
                  <Avatar name={c.name} src={c.avatarUrl} color={c.avatarColor} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">{c.name}</p>
                    <p className="truncate text-xs text-slate-500">{c.tagline || c.category}</p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState icon="⭐" title="No favourites yet" description="Mark a character as favourite to pin it here." />
          )}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Recent conversations</h2>
            <Link to="/call-history" className="text-sm text-brand-300 hover:text-brand-200">
              View all
            </Link>
          </div>
          {data?.recentCalls?.length ? (
            <div className="space-y-3">
              {data.recentCalls.map((c) => (
                <Link
                  key={c.id || c._id}
                  to="/call-history"
                  className="card flex items-center gap-3 p-4 transition hover:border-white/15"
                >
                  <Avatar
                    name={c.character?.name}
                    src={c.character?.avatarUrl}
                    color={c.character?.avatarColor}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-white">{c.character?.name || 'Unknown'}</p>
                    <p className="text-xs text-slate-500">{timeAgo(c.startedAt)}</p>
                  </div>
                  <span className="text-sm text-slate-400">{formatDuration(c.durationSeconds)}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState icon="📞" title="No calls yet" description="Start your first call with a character." />
          )}
        </section>
      </div>
    </div>
  );
}

function StatCard({ label, value, to, emoji }) {
  return (
    <Link to={to} className="card p-4 transition hover:border-white/15">
      <div className="text-2xl">{emoji}</div>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
      <p className="text-xs text-slate-500">{label}</p>
    </Link>
  );
}
