import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import styled from '@emotion/styled';
import App from '../App';
import { ApiError, createApi, errorMessage } from '../api';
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
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState('');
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

  const setup = session?.configured === false;

  async function login(event: FormEvent) {
    event.preventDefault();
    if (setup && password !== confirmation) {
      setError('確認用パスワードが一致しません。');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const path = setup ? '/web-session/setup' : '/web-session/login';
      await sessionApi(path, { method: 'POST', body: setup ? { code, password } : { password } });
      setCode('');
      setSession({ configured: true, authenticated: true });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setAttempt(value => value + 1);
      setError(errorMessage(cause));
    } finally {
      setPassword('');
      setConfirmation('');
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
    <PanelHead><h1>{setup ? 'EZ Monitor の初期ログイン設定' : 'EZ Monitor にログイン'}</h1></PanelHead>
    <form onSubmit={login}>
      {session && <>
        {setup && <Field>セットアップコード
          <Input value={code} onChange={event => setCode(event.target.value)} autoComplete="off"
            spellCheck={false} required disabled={busy} />
          <small>サーバーを起動した端末の「Web UI setup code」を入力してください。</small>
        </Field>}
        <Field>{setup ? '新しいパスワード' : 'パスワード'}
          <Input type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={password}
            onChange={event => setPassword(event.target.value)} minLength={setup ? 12 : undefined}
            maxLength={setup ? 256 : undefined} required disabled={busy} />
        </Field>
        {setup && <Field>パスワードの確認
          <Input type="password" autoComplete="new-password" value={confirmation}
            onChange={event => setConfirmation(event.target.value)} required disabled={busy} />
        </Field>}
        <div><Button primary type="submit" disabled={busy}>
          {setup ? 'パスワードを設定してログイン' : busy ? 'ログイン中…' : 'ログイン'}
        </Button></div>
      </>}
      {error && <Notice bad role="alert">{error}</Notice>}
      {!session && (error
        ? <div><Button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}>再試行</Button></div>
        : <p role="status">接続を確認しています…</p>)}
    </form>
  </Panel></Layout>;
}
