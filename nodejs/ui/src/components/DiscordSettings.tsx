import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../api';
import { Button, Field, Input, Notice, Panel, PanelHead, Select, color } from '../styles';

interface BotStatus {
  configured: boolean; connected: boolean; busy: boolean; botName: string | null;
  channelId: string; error: string; lastSentAt: string | null; inviteUrl: string | null;
}
interface Channel { id: string; name: string }

export default function DiscordSettings({ api, onConnection }: { api: ReturnType<typeof createApi>; onConnection: () => void }) {
  const [status, setStatus] = useState<BotStatus | null>(null);
  const [token, setToken] = useState('');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelId, setChannelId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setStatus(null); setChannels([]);
    let pending = false;
    async function load(initial = false) {
      if (pending) return;
      pending = true;
      try {
        const next = await api<BotStatus>('/discord', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setStatus(next);
        if (initial) setChannelId(next.channelId);
      } catch (e) { if (!controller.signal.aborted) setError(errorMessage(e)); }
      finally { pending = false; if (!controller.signal.aborted) setLoading(false); }
    }
    void load(true);
    const timer = window.setInterval(() => void load(), 5000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [api]);

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  const disabled = busy || !!status?.busy || loading;
  return <Panel aria-label="Discord Bot 設定">
    <PanelHead><div><h2>Discord Bot 設定</h2><p>Bot の接続と障害・復旧通知を設定します。</p></div></PanelHead>
    <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <p style={{ margin: 0, lineHeight: 1.8 }}>Bot はこのアプリに内蔵されています。トークンを入力して接続し、初回はサーバーへ招待して通知先を選択してください。</p>
      {error && <Notice bad role="alert">{error}</Notice>}
      {message && <Notice role="status">{message}</Notice>}
      {loading ? <p>設定を読み込み中…</p> : status && <Notice>接続状態: {status.connected ? `接続済み (${status.botName})` : status.busy ? '接続中…' : status.configured ? '未接続（設定保存済み）' : '未設定'}</Notice>}
      {status?.error && <Notice bad role="alert">{status.error}</Notice>}
      {!status && !loading && <Button onClick={onConnection}>接続設定を開く</Button>}
      <form onSubmit={e => { e.preventDefault(); void perform(async () => {
        const next = await api<BotStatus>('/discord', { method: 'PUT', body: { token: token.trim() } });
        setStatus(next); setToken(''); setChannelId(''); setChannels([]);
        setMessage('接続しました。Bot を招待し、通知先を選択してください。');
      }); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Field>Bot トークン<Input aria-label="Bot トークン" type="password" autoComplete="new-password" value={token} onChange={e => setToken(e.target.value)} placeholder={status?.configured ? '変更・再接続時に入力' : 'Discord Developer Portal の Bot トークン'} disabled={disabled || !status} />
          <small>トークンはサーバーに暗号化して保存されます。再起動後も自動接続します。変更すると通知先の再選択が必要です。</small>
        </Field>
        <Button primary type="submit" disabled={disabled || !status || !token.trim()}>{busy ? '処理中…' : '保存して接続'}</Button>
      </form>
      {status?.inviteUrl && <a href={status.inviteUrl} target="_blank" rel="noreferrer">Bot を Discord サーバーに招待 ↗</a>}
      <Panel>
        <PanelHead><h2>障害・復旧通知</h2></PanelHead>
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Button disabled={disabled || !status?.connected} onClick={() => void perform(async () => {
            setChannels(await api<Channel[]>('/discord/channels'));
            setMessage('一覧を更新しました。送信可能なチャンネルがない場合は、招待と権限を確認してください。');
          })}>チャンネル一覧を更新</Button>
          <Field>通知先チャンネル<Select aria-label="通知先チャンネル" value={channelId} disabled={disabled || !status?.connected} onChange={e => setChannelId(e.target.value)}>
            <option value="">チャンネルを選択</option>
            {status?.channelId && !channels.some(row => row.id === status.channelId) && <option value={status.channelId}>保存済み ({status.channelId})</option>}
            {channels.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
          </Select><small>保存後に発生した障害・復旧を通知します。通知先の変更時は、以前の送信待ち通知を破棄します。</small></Field>
          <Button disabled={disabled || !status?.connected || !channelId} onClick={() => void perform(async () => {
            setStatus(await api<BotStatus>('/discord', { method: 'PUT', body: { channelId } }));
            setMessage('通知先を保存しました。');
          })}>通知先を保存</Button>
          <Button disabled={disabled || !status?.connected || !status.channelId} onClick={() => void perform(async () => {
            setStatus(await api<BotStatus>('/discord/test', { method: 'POST' })); setMessage('テスト通知を送信しました。');
          })}>テスト通知を送信</Button>
          {status?.lastSentAt && <small style={{ color: color.muted }}>最終送信: {new Date(status.lastSentAt).toLocaleString('ja-JP')}</small>}
        </div>
      </Panel>
      <p style={{ margin: 0, lineHeight: 1.8 }}>Discord の <code>/ez-status</code> で監視状態を確認できます。通知先と同じサーバーで「サーバー管理」権限を持つユーザーが利用でき、結果は本人だけに表示されます。コマンドの反映に時間がかかる場合があります。</p>
      {status?.configured && (removing ? <Notice><div>Bot の接続を解除し、保存したトークンと通知先を削除します。<div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <Button danger disabled={disabled} onClick={() => void perform(async () => {
          setStatus(await api<BotStatus>('/discord', { method: 'DELETE' })); setToken(''); setChannels([]); setChannelId(''); setRemoving(false); setMessage('設定を削除しました。');
        })}>設定を削除する</Button><Button disabled={disabled} onClick={() => setRemoving(false)}>キャンセル</Button>
      </div></div></Notice> : <Button danger disabled={disabled} onClick={() => setRemoving(true)}>接続解除・設定を削除</Button>)}
    </div>
  </Panel>;
}
