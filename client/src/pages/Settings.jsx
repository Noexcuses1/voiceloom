import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuthStore } from '../store/authStore';
import { Banner } from '../components/ui/EmptyState';
import { Spinner } from '../components/ui/Spinner';
import { formatDateTime } from '../lib/utils';

export function Settings() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);

  useEffect(() => {
    api('/api/config').then(setConfig).catch(() => {});
  }, []);

  const providers = [
    { key: 'elevenlabs', label: 'ElevenLabs', desc: 'Voice cloning & real-time calling', ready: config?.providers?.elevenlabs },
    { key: 'deepseek', label: 'DeepSeek', desc: 'Memory extraction (optional)', ready: config?.providers?.deepseek },
    { key: 'cloudinary', label: 'Cloudinary', desc: 'Avatar image storage (optional)', ready: config?.providers?.cloudinary },
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 pb-24 md:pb-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Account and provider configuration.</p>
      </header>

      <section className="card p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Account</h2>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between border-b border-white/5 pb-3">
            <dt className="text-slate-400">Username</dt>
            <dd className="font-medium text-white">{user?.username}</dd>
          </div>
          <div className="flex justify-between border-b border-white/5 pb-3">
            <dt className="text-slate-400">Member since</dt>
            <dd className="font-medium text-white">{user?.createdAt ? formatDateTime(user.createdAt) : '—'}</dd>
          </div>
        </dl>
        <button
          className="btn-danger mt-5"
          onClick={() => {
            logout();
            navigate('/login');
          }}
        >
          Log out
        </button>
      </section>

      <section className="card mt-6 p-6">
        <h2 className="mb-4 text-base font-semibold text-white">Providers</h2>
        {!config ? (
          <div className="flex items-center gap-2 text-sm text-slate-400"><Spinner className="h-4 w-4" /> Checking…</div>
        ) : (
          <div className="space-y-3">
            {providers.map((p) => (
              <div key={p.key} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 p-3">
                <div>
                  <p className="font-medium text-white">{p.label}</p>
                  <p className="text-xs text-slate-500">{p.desc}</p>
                </div>
                <span className={`chip !border ${p.ready ? '!border-emerald-500/30 !text-emerald-300' : '!border-amber-500/30 !text-amber-300'}`}>
                  {p.ready ? 'Configured' : 'Not set'}
                </span>
              </div>
            ))}
            {!config.providers.elevenlabs && (
              <Banner tone="warn" title="ElevenLabs is required for voice features">
                Set <code className="rounded bg-black/30 px-1">ELEVENLABS_API_KEY</code> in the server <code className="rounded bg-black/30 px-1">.env</code> file.
              </Banner>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
