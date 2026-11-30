import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Power } from 'lucide-react';
import { errorMessage } from '../api';
import type { createApi } from '../api';
import { Button, Field, Input, Mono, Notice, Panel, PanelHead, Table, TableWrap } from '../styles';

type Pc = { name: string; mac: string };

export default function WolClient({ api }: { api: ReturnType<typeof createApi> }) {
  const [pcs, setPcs] = useState<Pc[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [mac, setMac] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    setPcs([]);
    api<Pc[]>('/wol-client/pcs', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setPcs(data); })
      .catch(error => { if (!controller.signal.aborted) setLoadError(errorMessage(error)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api]);

  async function run(action: () => Promise<string>) {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      setResult({ text: await action() });
    } catch (error) {
      setResult({ text: errorMessage(error), bad: true });
    } finally {
      setBusy(false);
    }
  }

  function send(address: string, label = address) {
    return run(async () => {
      await api('/wol-client', { method: 'POST', body: { mac: address } });
      return `${label} のマジックパケットを送信しました。`;
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter?.getAttribute('value') === 'send') {
      void send(mac.trim());
      return;
    }
    void run(async () => {
      const pc = await api<Pc>('/wol-client/pcs', { method: 'POST', body: { name, mac } });
      setPcs(rows => [...rows, pc]);
      setName('');
      setMac('');
      return `${pc.name} を登録しました。`;
    });
  }

  return <div style={{ display: 'grid', gap: 20, maxWidth: 760 }}>
    <Panel>
      <PanelHead><div><h2>Wake-on-LAN</h2><p>サーバーと同じ LAN にある機器に起動パケットを送信します。</p></div></PanelHead>
      <form onSubmit={submit} style={{ display: 'grid', gap: 16, padding: 22 }}>
        <Field>MAC アドレス
          <Input value={mac} onChange={event => setMac(event.target.value)}
            placeholder="00:11:22:33:44:55" autoComplete="off" spellCheck={false} required disabled={busy} />
        </Field>
        <Field>PC 名（登録時に入力）
          <Input value={name} onChange={event => setName(event.target.value)} maxLength={100} disabled={busy} />
        </Field>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Button primary type="submit" value="register" disabled={busy || loading || !!loadError || !name.trim()}><Plus />PC を登録</Button>
          <Button type="submit" value="send" disabled={busy}><Power />起動パケットを送信</Button>
        </div>
        {result && <Notice bad={result.bad} role={result.bad ? 'alert' : 'status'}>{result.text}</Notice>}
      </form>
    </Panel>
    <Panel>
      <PanelHead><h2>登録済み PC</h2></PanelHead>
      {loadError ? <div style={{ padding: 22 }}><Notice bad role="alert">{loadError}</Notice></div>
        : loading || !pcs.length ? <p style={{ padding: '0 22px' }}>{loading ? '読み込み中…' : '登録済みの PC はありません。'}</p>
        : <TableWrap><Table aria-label="登録済み PC">
          <thead><tr><th>PC 名</th><th>MAC アドレス</th><th>操作</th></tr></thead>
          <tbody>{pcs.map(pc => <tr key={pc.mac}>
            <td style={{ overflowWrap: 'anywhere' }}>{pc.name}</td>
            <td><Mono>{pc.mac}</Mono></td>
            <td><Button compact type="button" aria-label={`${pc.name} の起動パケットを送信`}
              disabled={busy} onClick={() => void send(pc.mac, pc.name)}><Power />起動</Button></td>
          </tr>)}</tbody>
        </Table></TableWrap>}
    </Panel>
  </div>;
}
