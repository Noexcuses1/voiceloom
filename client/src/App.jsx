import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { AppLayout } from './components/layout/AppLayout';
import { MobileNav } from './components/layout/AppLayout';
import { FullPageLoader } from './components/ui/Spinner';
import { WakeScreen } from './components/WakeScreen';
import { checkServerHealth } from './lib/serverWake';
import { AuthPage } from './pages/auth/AuthPage';
import { Dashboard } from './pages/Dashboard';
import { Characters } from './pages/Characters';
import { CharacterEditor } from './pages/CharacterEditor';
import { Groups } from './pages/Groups';
import { GroupDetail } from './pages/GroupDetail';
import { GroupConversation } from './pages/GroupConversation';
import { VoiceStudio } from './pages/VoiceStudio';
import { CallHistory } from './pages/CallHistory';
import { Memories } from './pages/Memories';
import { Settings } from './pages/Settings';
import { ErrorBoundary, CallRecovery } from './components/ErrorBoundary';

// CallScreen is a named export; map it to the default export React.lazy expects.
const CallScreen = lazy(() =>
  import('./pages/call/CallScreen').then((m) => ({ default: m.CallScreen }))
);

export default function App() {
  const { token, bootstrapped, bootstrap } = useAuthStore();
  const navigate = useNavigate();
  const [serverState, setServerState] = useState('checking'); // checking | awake | sleeping
  const bootedRef = useRef(false);

  // Check backend availability before anything else so the user is not
  // left staring at a hanging spinner during a Render Free cold start.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ready = await checkServerHealth();
      if (!cancelled) setServerState(ready ? 'awake' : 'sleeping');
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (serverState === 'awake' && !bootedRef.current) {
      bootedRef.current = true;
      bootstrap();
    }
  }, [serverState, bootstrap]);

  useEffect(() => {
    const onUnauthorized = () => navigate('/login');
    window.addEventListener('voiceloom:unauthorized', onUnauthorized);
    return () => window.removeEventListener('voiceloom:unauthorized', onUnauthorized);
  }, [navigate]);

  if (serverState === 'checking') {
    return (
      <div className="flex h-screen items-center justify-center">
        <FullPageLoader label="Connecting to server…" />
      </div>
    );
  }

  if (serverState === 'sleeping') {
    return <WakeScreen onReady={() => setServerState('awake')} />;
  }

  if (!bootstrapped) {
    return (
      <div className="flex h-screen items-center justify-center">
        <FullPageLoader label="Loading…" />
      </div>
    );
  }

  return (
    <>
      <Routes>
        <Route path="/login" element={token ? <Navigate to="/dashboard" replace /> : <AuthPage mode="login" />} />
        <Route path="/register" element={token ? <Navigate to="/dashboard" replace /> : <AuthPage mode="register" />} />

        <Route element={token ? <AppLayout /> : <Navigate to="/login" replace />}>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/characters" element={<Characters />} />
          <Route path="/characters/new" element={<CharacterEditor />} />
          <Route path="/characters/:id/edit" element={<CharacterEditor />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/groups/:id" element={<GroupDetail />} />
          <Route path="/groups/:id/conversation/:conversationId" element={<GroupConversation />} />
          <Route path="/family" element={<Navigate to="/groups" replace />} />
          <Route path="/voice-studio" element={<VoiceStudio />} />
          <Route path="/call-history" element={<CallHistory />} />
          <Route path="/memories" element={<Memories />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        <Route
          path="/call/:characterId"
          element={
            token ? (
              <ErrorBoundary renderFallback={({ error, reset }) => <CallRecovery error={error} reset={reset} />}>
                <Suspense fallback={<div className="flex h-screen items-center justify-center"><FullPageLoader label="Preparing call…" /></div>}>
                  <CallScreen />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <Navigate to="/login" replace />
            )
          }
        />

        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      <MobileNav />
    </>
  );
}
