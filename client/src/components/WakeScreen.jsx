import { useState } from 'react';
import { wakeServer } from '../lib/serverWake';
import { Spinner } from './ui/Spinner';

const STATUS_DOT = {
  idle: 'bg-amber-400',
  waking: 'bg-amber-400 animate-pulse',
  ready: 'bg-emerald-400',
  error: 'bg-rose-400',
};

const STATUS_TEXT = {
  idle: 'Server is sleeping',
  waking: 'Waking up…',
  ready: 'Server is ready',
  error: 'Wake-up failed',
};

export function WakeScreen({ onReady, onCancel }) {
  const [state, setState] = useState('idle'); // idle | waking | ready | error
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState(0);
  const [attempt, setAttempt] = useState(0);

  async function handleWake() {
    setState('waking');
    setMessage('Waking up your server...');
    setProgress(0);

    const ok = await wakeServer({
      onStatus: ({ message: m, progress: p, attempt: a }) => {
        setMessage(m);
        setProgress(p);
        if (a) setAttempt(a);
      },
    });

    if (ok) {
      setState('ready');
      setMessage('Server is ready!');
      setProgress(1);
      setTimeout(() => onReady?.(), 900);
    } else {
      setState('error');
      setMessage('Could not wake the server. Please try again.');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-brand-500 to-fuchsia-500 shadow-lg shadow-brand-500/30">
          <svg className="h-10 w-10 text-white" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 3c-4.97 0-9 4.03-9 9s4.03 9 9 9 9-4.03 9-9-4.03-9-9-9zm0 2c.36 0 .71.03 1.05.08l-2.55 2.55c-.3-.13-.63-.2-.98-.2a2.75 2.75 0 100 5.5c.35 0 .68-.07.98-.2l-2.55 2.55A7 7 0 015 12c0-3.86 3.14-7 7-7zm0 14a7 7 0 01-3.48-.9l2.55-2.55c.3.13.63.2.98.2a2.75 2.75 0 100-5.5c-.35 0-.68.07-.98.2l2.55-2.55A7 7 0 0119 12c0 3.86-3.14 7-7 7z" />
          </svg>
        </div>

        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5">
          <span className={`h-2 w-2 rounded-full ${STATUS_DOT[state]}`} />
          <span className="text-xs font-medium text-slate-300">{STATUS_TEXT[state]}</span>
        </div>

        <h1 className="text-2xl font-bold text-white sm:text-3xl">
          Your AI Calling Server Is Sleeping
        </h1>
        <p className="mx-auto mt-3 max-w-sm text-sm text-slate-400">
          Our server is hosted on a free service and may sleep when inactive. Wake it up to
          start calling your AI characters.
        </p>

        <div className="mt-8">
          {state === 'idle' && (
            <button className="btn-primary w-full !py-3 text-base" onClick={handleWake}>
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z" />
              </svg>
              Wake Up Server
            </button>
          )}

          {(state === 'waking' || state === 'ready') && (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-3">
                {state === 'waking' ? (
                  <Spinner className="h-8 w-8 text-brand-400" />
                ) : (
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20">
                    <svg className="h-5 w-5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </div>
                )}
                <p className="text-sm font-medium text-slate-200">{message}</p>
              </div>

              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full bg-brand-500 transition-all duration-500 ease-out"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="text-xs text-slate-500">
                This can take up to a minute on a free Render instance.
              </p>
            </div>
          )}

          {state === 'error' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {message}
              </div>
              <button className="btn-primary w-full !py-3" onClick={handleWake}>
                Try Again
              </button>
            </div>
          )}
        </div>

        {onCancel && (state === 'idle' || state === 'error') && (
          <button
            onClick={onCancel}
            className="mt-4 text-sm text-slate-500 transition hover:text-slate-300"
          >
            ← Back
          </button>
        )}
      </div>
    </div>
  );
}
