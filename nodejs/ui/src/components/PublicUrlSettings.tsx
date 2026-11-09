import { useEffect, useState } from 'react';
import type { createApi } from '../api';
import { errorMessage } from '../api';
import { Button, Field, Input, Notice, Panel, PanelHead } from '../styles';

interface PublicUrl { publicBaseUrl: string; effectiveBaseUrl: string; source: 'settings' | 'environment' | 'default' }
export default function PublicUrlSettings({ api, onChange }: { api: ReturnType<typeof createApi>; onChange: (url: string) => void }) {
  const [settings, setSettings] = useState<PublicUrl | null>(null);
  const [value, setValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setMessage(''); setSettings(null); onChange('');
    api<PublicUrl>('/server-settings', { signal: controller.signal }).then(next => {
      if (controller.signal.aborted) return;
      setSettings(next); setValue(next.publicBaseUrl); onChange(next.effectiveBaseUrl);
    }).catch(e => { if (!controller.signal.aborted) setError(errorMessage(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, onChange]);
  async function save(publicBaseUrl: string) {
    setBusy(true); setError(''); setMessage('');
    try {
      const next = await api<PublicUrl>('/server-settings', { method: 'PUT', body: { publicBaseUrl } });
      setSettings(next); setValue(next.publicBaseUrl); onChange(next.effectiveBaseUrl);
      setMessage('公開 URL を保存しました。次に発行・再発行する Push URL に反映されます。');
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <Panel aria-label="公開 URL 設定">
    <PanelHead><div><h2>公開 URL 設定</h2><p>外部からアクセスする URL と、Push URL の発行元を設定します。</p></div></PanelHead>
    <form onSubmit={e => { e.preventDefault(); void save(value); }} style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
      {error && <Notice bad role="alert">{error}</Notice>}
      {message && <Notice role="status">{message}</Notice>}
      {loading ? <p>公開 URL を読み込み中…</p> : settings && <Notice><div style={{ overflowWrap: 'anywhere' }}>現在の公開 URL: {settings.effectiveBaseUrl}<br /><small>設定元: {settings.source === 'settings' ? 'この画面の設定' : settings.source === 'environment' ? '環境変数 PUBLIC_BASE_URL' : '既定値'}</small></div></Notice>}
      <Field>公開ベース URL<Input aria-label="公開ベース URL" type="url" value={value} onChange={e => setValue(e.target.value)} placeholder={settings?.effectiveBaseUrl || 'https://monitor.example.com'} maxLength={2048} disabled={loading || busy || !settings} />
        <small>例: https://monitor.example.com または http://192.168.1.10:3000。パス（/app/ など）は含めません。空欄で保存すると環境変数・既定値に戻ります。</small>
      </Field>
      <p style={{ margin: 0, lineHeight: 1.8 }}>保存後すぐに反映し、再起動後も保持します。既に発行した Push URL は自動更新されません。必要な監視の Push URL を再発行してください。</p>
      <p style={{ margin: 0, lineHeight: 1.8 }}>この設定では待ち受けポート・DNS・HTTPS・リバースプロキシは変更しません。外部からアクセスできるように構成済みの URL を指定してください。</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><Button primary type="submit" disabled={loading || busy || !settings}>{busy ? '保存中…' : '公開 URL を保存'}</Button><Button type="button" disabled={loading || busy || !settings?.publicBaseUrl} onClick={() => void save('')}>環境変数・既定値に戻す</Button></div>
    </form>
  </Panel>;
}
