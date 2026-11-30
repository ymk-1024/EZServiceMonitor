import { useState } from 'react';
import { createApi, errorMessage } from '../api';
import { Button, Input, Notice, Select } from '../styles';

type OsProduct = { cpeNameId: string; cpeName: string; title: string; version: string };
type SearchResult = { products: OsProduct[]; total: number; nextStartIndex: number | null };

export default function ManualOsRegistration({ api, onRegistered }: { api: ReturnType<typeof createApi>; onRegistered: () => Promise<unknown> }) {
  const [name, setName] = useState('');
  const [osName, setOsName] = useState('');
  const [version, setVersion] = useState('');
  const [products, setProducts] = useState<OsProduct[]>([]);
  const [selected, setSelected] = useState('');
  const [next, setNext] = useState<number | null>(null);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function clearSearch() { setProducts([]); setSelected(''); setNext(null); setSearched(false); setError(''); }
  async function search(startIndex = 0) {
    setBusy(true); setError('');
    try {
      const query = new URLSearchParams({ name: osName, version, startIndex: String(startIndex) });
      const result = await api<SearchResult>(`/vulnerabilities/os/products?${query}`);
      setProducts(previous => startIndex ? [...previous, ...result.products] : result.products);
      if (!startIndex) setSelected('');
      setNext(result.nextStartIndex); setSearched(true);
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function register() {
    setBusy(true); setError('');
    try {
      await api('/vulnerabilities/os', { method: 'POST', body: { name, cpeNameId: selected } });
      setName(''); setOsName(''); setVersion(''); clearSearch(); await onRegistered();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <section aria-label="OSを手動登録" style={{ marginTop: 24 }}>
    <h3>OSを手動登録</h3>
    <p>Windows・Windows Server・Ubuntu・Debianなど、OS名とバージョンで検索し、使用中の製品・エディションを選択してください。</p>
    <div style={{ display: 'grid', gap: 12, maxWidth: 680 }}>
      <label>登録名<Input aria-label="OS監視の登録名" placeholder="例: 決済サービス 本番サーバー" maxLength={200} value={name} disabled={busy} onChange={e => setName(e.target.value)} /></label>
      <form onSubmit={e => { e.preventDefault(); void search(); }} style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 12 }}>
        <label style={{ flex: '1 1 180px' }}>OS名<Input aria-label="OS名" placeholder="例: Windows Server / Ubuntu / Debian" required minLength={2} maxLength={100} value={osName} disabled={busy} onChange={e => { setOsName(e.target.value); clearSearch(); }} /></label>
        <label style={{ flex: '1 1 120px' }}>バージョン<Input aria-label="OSバージョン" placeholder="例: 2022 / 22.04 / 12.0" required maxLength={50} value={version} disabled={busy} onChange={e => { setVersion(e.target.value); clearSearch(); }} /></label>
        <Button disabled={busy || osName.trim().length < 2 || !version.trim()}>{busy ? '処理中…' : 'OS製品を検索'}</Button>
      </form>
      {error && <Notice bad role="alert">{error}</Notice>}
      {searched && <>
        {!products.length ? <p role="status">一致するOS製品が見つかりません。OS名・バージョンの表記を変えて検索してください。</p> : <label>使用しているOS製品<Select aria-label="OS製品" style={{ width: '100%', minWidth: 0 }} value={selected} disabled={busy} onChange={e => setSelected(e.target.value)}><option value="">製品・エディションを選択</option>{products.map(p => <option key={p.cpeNameId} value={p.cpeNameId}>{p.title}</option>)}</Select></label>}
        {next !== null && <Button disabled={busy} onClick={() => void search(next)}>検索結果をさらに表示</Button>}
        {selected && <p style={{ overflowWrap: 'anywhere', fontSize: 12 }}>{products.find(p => p.cpeNameId === selected)?.cpeName}</p>}
        <Button primary disabled={busy || !selected || !name.trim()} onClick={() => void register()}>このOSを登録</Button>
      </>}
      <p>検査結果はOS製品に関連する脆弱性の候補です。適用済みの更新プログラムやLinuxの修正バックポートは自動判定しません。個別の対策状況を確認してください。</p>
    </div>
  </section>;
}
