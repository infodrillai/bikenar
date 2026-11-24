import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, PasswordInput, Skeleton, Stack, TextInput } from '@mantine/core';
import ReportsApp from '../App';
import UserManagement from './UserManagement';
import { accessChanged, request } from './api';
import { OutletScope } from './outletFilters';
import './auth.css';

function SignIn({ session, onSession, onLogout }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const changing = Boolean(session);

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    setBusy(true);
    setError('');
    try {
      const next = changing
        ? await request('auth/password', { method: 'POST', body: { currentPassword: fields.get('currentPassword'), password } })
        : await request('auth/login', { method: 'POST', body: { username: fields.get('username'), password } });
      onSession(next);
    } catch (error) {
      if (changing && error.status === 401) onSession(null);
      else setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel" aria-labelledby="auth-heading">
        <img src="/bikaner-elite-logo.png" alt="Bikaner Elite" className="auth-logo" />
        <h1 id="auth-heading">{changing ? 'Set your password' : 'Sign in to reports'}</h1>
        {changing && <p>Signed in as <strong>{session.user.username}</strong>. Set a new password to continue.</p>}
        <form onSubmit={submit}>
          <Stack gap="md">
            {error && <Alert color="red" role="alert">{error}</Alert>}
            {changing
              ? <PasswordInput name="currentPassword" label="Temporary password" autoComplete="current-password" required />
              : <TextInput name="username" label="Username" autoComplete="username" autoCapitalize="none" required />}
            <PasswordInput name="password" label={changing ? 'New password' : 'Password'}
              description={changing ? 'Use at least 12 characters.' : undefined}
              autoComplete={changing ? 'new-password' : 'current-password'}
              minLength={changing ? 12 : undefined} required />
            <Button type="submit" loading={busy}>{changing ? 'Save password' : 'Sign in'}</Button>
            {changing && <Button variant="subtle" disabled={busy} onClick={onLogout}>Sign out</Button>}
          </Stack>
        </form>
      </section>
    </main>
  );
}

export default function AuthApp() {
  const [session, setSession] = useState(undefined);
  const [error, setError] = useState('');
  const [admin, setAdmin] = useState(false);
  const pending = useRef(null);

  const updateSession = useCallback(next => {
    pending.current?.abort();
    pending.current = null;
    setSession(next);
    if (!next?.user.isSuperAdmin) setAdmin(false);
  }, []);

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    try {
      const next = await request('auth/session', { signal: controller.signal });
      if (!controller.signal.aborted) {
        updateSession(next);
        setError('');
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error.status === 401) {
        updateSession(null);
        setError('');
      } else {
        setError(error.message);
      }
    }
  }, [updateSession]);

  useEffect(() => {
    refresh();
    return () => pending.current?.abort();
  }, [refresh]);

  const signedIn = Boolean(session);
  const expiresAt = session?.user.expiresAt;
  useEffect(() => {
    if (!signedIn) return;
    const timer = window.setTimeout(() => updateSession(null), Math.max(0, Date.parse(expiresAt) - Date.now()));
    const onVisible = () => { if (!document.hidden) refresh(); };
    window.addEventListener('focus', refresh);
    window.addEventListener(accessChanged, refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener(accessChanged, refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn, expiresAt, refresh, updateSession]);

  async function logout() {
    try {
      await request('auth/logout', { method: 'POST' });
      updateSession(null);
      setError('');
    } catch (error) {
      setError(error.message);
    }
  }

  if (session === undefined || error) {
    return <main className="auth-shell"><section className="auth-panel" aria-label="Session" aria-busy={!error}>
      {error ? <Stack><Alert color="red" role="alert">{error}</Alert><Button onClick={refresh}>Retry</Button>
        {session && <Button variant="subtle" onClick={logout}>Sign out</Button>}</Stack>
        : <Stack><Skeleton height={42} width={80} /><Skeleton height={30} /><Skeleton height={42} /><Skeleton height={42} /></Stack>}
    </section></main>;
  }
  if (!session || session.user.mustChangePassword) {
    return <SignIn key={session?.user.id || 'login'} session={session} onSession={updateSession} onLogout={logout} />;
  }
  if (admin && session.user.isSuperAdmin) {
    return <UserManagement onBack={() => { setAdmin(false); refresh(); }} onLogout={logout} />;
  }
  const outletIds = session.user.isSuperAdmin ? null : session.user.outletIds ?? null;
  return <OutletScope.Provider value={outletIds}>
    <ReportsApp key={JSON.stringify([session.user.id, outletIds])} session={session} onLogout={logout}
      onDirectory={refresh} onAdmin={() => setAdmin(true)} />
  </OutletScope.Provider>;
}
