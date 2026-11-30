import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import styled from '@emotion/styled';
import App from '../App';
import { createApi, errorMessage } from '../api';
import { Button, Field, Input, Notice, Panel, PanelHead } from '../styles';

const Layout = styled.main`
  min-height: 100dvh; display: grid; place-items: center; padding: 24px;
  > section { width: min(100%, 420px); }
  h1 { font-size: 20px; margin: 0; }
  form { display: grid; gap: 16px; padding: 22px; }
`;
const sessionApi = createApi();
type Session = { configured: boolean; authenticated: boolean };

export default function WebLogin() {
  const [session, setSession] = useState<Session | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const api = useMemo(() => createApi(() => {
    setSession({ configured: true, authenticated: false });
    setError('セッションが終了しました。もう一度ログインしてください。');
  }), []);

  useEffect(() => {
    const controller = new AbortController();
    sessionApi<Session>('/web-session', { signal: controller.signal })
      .then(setSession)
      .catch(cause => { if (!controller.signal.aborted) setError(errorMessage(cause)); });
    return () => controller.abort();
  }, [attempt]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await sessionApi('/web-session/login', { method: 'POST', body: { password } });
      setSession({ configured: true, authenticated: true });
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPassword('');
      setBusy(false);
    }
  }

  async function logout() {
    await sessionApi('/web-session/logout', { method: 'POST' });
    setError('');
    setSession({ configured: true, authenticated: false });
  }

  if (session?.authenticated) return <App api={api} onLogout={logout} />;

  return <Layout><Panel>
    <PanelHead><h1>EZ Monitor にログイン</h1></PanelHead>
    <form onSubmit={login}>
      {session?.configured && <>
        <Field>パスワード<Input type="password" autoComplete="current-password" value={password}
          onChange={event => setPassword(event.target.value)} required disabled={busy} /></Field>
        <div><Button primary type="submit" disabled={busy}>{busy ? 'ログイン中…' : 'ログイン'}</Button></div>
      </>}
      {session && !session.configured && <Notice bad role="alert">サーバーの設定で WEB_UI_PASSWORD を設定し、サーバーを再起動してください。</Notice>}
      {error && <Notice bad role="alert">{error}</Notice>}
      {!session && (error
        ? <div><Button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>再試行</Button></div>
        : <p role="status">接続を確認しています…</p>)}
    </form>
  </Panel></Layout>;
}
