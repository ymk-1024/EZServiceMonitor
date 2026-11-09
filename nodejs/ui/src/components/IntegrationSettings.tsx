import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../api';
import { Button, Field, Input, Mono, Notice, Panel, PanelHead, Table, TableWrap } from '../styles';

interface IntegrationKey { uuid: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }
export default function IntegrationSettings({ api, publicBaseUrl }: { api: ReturnType<typeof createApi>; publicBaseUrl?: string }) {
  const [keys, setKeys] = useState<IntegrationKey[]>([]);
  const [name, setName] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revoking, setRevoking] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setToken(''); setError(''); setKeys([]); setMessage(''); setRevoking('');
    api<IntegrationKey[]>('/integration-keys', { signal: controller.signal }).then(rows => {
      if (!controller.signal.aborted) setKeys(rows);
    }).catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api]);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <Panel aria-label="外部連携 API 設定">
    <PanelHead><div><h2>外部連携 API</h2><p>外部アプリから監視データを取得するための読み取り専用キーを管理します。</p></div></PanelHead>
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <p style={{ margin: 0, lineHeight: 1.8 }}>監視の一覧・現在の状態・実行結果・障害履歴を取得できます。キーはすべての監視データを読み取れます。監視の追加・変更・削除はできません。</p>
      <Field>API ベース URL<Input aria-label="API ベース URL" readOnly value={`${(publicBaseUrl || window.location.origin).replace(/\/$/, '')}/api/v1`} onFocus={e => e.target.select()} /></Field>
      <div style={{ lineHeight: 1.9, overflowWrap: 'anywhere' }}><Mono>GET /api/v1/summary</Mono> — 状態別の件数<br /><Mono>GET /api/v1/monitors</Mono> — 一覧・状態<br /><Mono>GET /api/v1/monitors/:id/results</Mono> — 実行結果<br /><Mono>GET /api/v1/monitors/:id/incidents</Mono> — 障害履歴<br /><small>Authorization ヘッダーに Bearer &lt;読み取り専用キー&gt; を指定します。</small></div>
      {error && <Notice bad role="alert">{error}</Notice>}
      {message && <Notice role="status">{message}</Notice>}
      {token && <Notice><div style={{ width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong>発行したキーはこの画面で一度だけ表示します。安全な場所に控えてください。</strong>
        <Input aria-label="発行した読み取り専用キー" readOnly value={token} onFocus={e => e.target.select()} autoComplete="off" />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button disabled={busy} onClick={() => void perform(async () => { await navigator.clipboard.writeText(token); setMessage('キーをコピーしました。'); })}>キーをコピー</Button><Button onClick={() => setToken('')}>控えたので非表示にする</Button></div>
      </div></Notice>}
      <form onSubmit={event => { event.preventDefault(); void perform(async () => {
        const { token: issued, ...row } = await api<IntegrationKey & { token: string }>('/integration-keys', { method: 'POST', body: { name: name.trim() } });
        setToken(issued); setKeys(current => [row, ...current]); setName(''); setMessage('読み取り専用キーを発行しました。');
      }); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field>キーの名前<Input aria-label="キーの名前" value={name} maxLength={100} onChange={e => setName(e.target.value)} placeholder="例: 外部ダッシュボード" disabled={busy || loading} /></Field>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button primary type="submit" disabled={busy || loading || !name.trim() || !!token}>読み取り専用キーを発行</Button><Button type="button" disabled={busy || loading} onClick={() => void perform(async () => { setKeys(await api<IntegrationKey[]>('/integration-keys')); })}>キー一覧を更新</Button></div>
      </form>
      {loading ? <p>キーを読み込み中…</p> : !keys.length ? <p>発行済みのキーはありません。</p> : <TableWrap><Table aria-label="外部連携キー一覧"><thead><tr><th>名前 / キー</th><th>最終使用</th><th>状態 / 操作</th></tr></thead><tbody>{keys.map(row => <tr key={row.uuid}>
        <td style={{ maxWidth: 240, overflowWrap: 'anywhere' }}>{row.name}<small><Mono>{row.prefix}…</Mono></small></td><td>{row.last_used_at ? new Date(row.last_used_at).toLocaleString('ja-JP') : '未使用'}</td>
        <td>{row.revoked_at ? '失効済み' : revoking === row.uuid ? <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span>このキーを失効しますか？</span><Button danger disabled={busy} onClick={() => void perform(async () => {
          await api(`/integration-keys/${row.uuid}`, { method: 'DELETE' });
          setKeys(current => current.map(key => key.uuid === row.uuid ? { ...key, revoked_at: new Date().toISOString() } : key));
          setRevoking(''); setToken(''); setMessage('キーを失効しました。');
        })}>失効する</Button><Button disabled={busy} onClick={() => setRevoking('')}>キャンセル</Button></div> : <Button compact danger disabled={busy} aria-label={`${row.name}のキーを失効`} onClick={() => setRevoking(row.uuid)}>失効</Button>}</td>
      </tr>)}</tbody></Table></TableWrap>}
    </div>
  </Panel>;
}
