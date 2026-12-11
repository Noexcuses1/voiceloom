import { Component } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * Generic React error boundary. When a descendant throws during render or
 * lifecycle, `renderFallback` is invoked instead of unmounting the whole tree.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return this.props.renderFallback({ error: this.state.error, reset: this.reset });
    }
    return this.props.children;
  }
}

/**
 * Recovery screen shown when the calling experience crashes. Provides a clear
 * message plus the ability to retry or return to the Voice Studio.
 */
export function CallRecovery({ error, reset }) {
  const navigate = useNavigate();

  const message = error?.message || 'Something went wrong while loading the call screen.';

  const isStaleBundle = /Failed to fetch dynamically imported module|Expected a JavaScript module|dynamically imported module/i.test(
    message
  );

  function hardReload() {
    try {
      sessionStorage.removeItem('voiceloom:chunk-reload');
    } catch {}
    window.location.reload();
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-rose-500 to-fuchsia-500 shadow-lg shadow-rose-500/30">
          <svg className="h-10 w-10 text-white" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
          </svg>
        </div>

        <h1 className="text-2xl font-bold text-white">Call screen failed to load</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm text-slate-400">{message}</p>

        {isStaleBundle && (
          <p className="mx-auto mt-3 max-w-sm text-xs text-slate-500">
            This usually happens after an update. Reload the app to get the latest version.
          </p>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {isStaleBundle ? (
            <button className="btn-primary" onClick={hardReload}>
              Reload app
            </button>
          ) : (
            <button className="btn-primary" onClick={reset}>
              Retry
            </button>
          )}
          <button className="btn-secondary" onClick={() => navigate('/voice-studio')}>
            Return to Voice Studio
          </button>
        </div>
      </div>
    </div>
  );
}
