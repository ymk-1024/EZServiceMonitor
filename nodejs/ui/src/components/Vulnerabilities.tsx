import { useEffect, useState } from 'react';
import { createApi, errorMessage } from '../api';
import { Button, Input, Notice, Panel, PanelHead, Table, TableWrap } from '../styles';
import ManualOsRegistration from './ManualOsRegistration';

type Finding = { name: string; version: string; id: string; summary: string; severity: string; fixed: string[]; url: string };
type Project = { id: string; name: string; filename: string; scanned_at: string | null; error: string | null; inventory: { os?: { title: string; cpeName: string }; packages: unknown[]; skipped: { name: string; version: string }[] }; findings: Finding[] };

export default function Vulnerabilities({ api }: { api: ReturnType<typeof createApi> }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = () => api<Project[]>('/vulnerabilities').then(setProjects);
  useEffect(() => {
    let live = true;
    const refresh = () => api<Project[]>('/vulnerabilities').then(rows => { if (live) setProjects(rows); }).catch(e => { if (live) setError(errorMessage(e)); });
    void refresh(); const timer = window.setInterval(() => void refresh(), 30000);
    return () => { live = false; window.clearInterval(timer); };
  }, [api]);
  async function action(task: () => Promise<unknown>) {
    setBusy(true); setError('');
    try { await task(); await load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <div style={{ display: 'grid', gap: 20 }}>
    <Panel style={{ padding: 20 }}>
      <h2>OS・ライブラリの脆弱性監視</h2>
      <p>登録後、6時間ごとに検査します。ライブラリはOSV、手動登録したOSはNVDで照会し、新しく検知した脆弱性は設定済みのDiscordへ通知します。</p>
      <p>package.json / Cargo.toml に対応。確定バージョンと間接依存関係を検査するには package-lock.json (v2/v3) / Cargo.lock を登録してください。</p>
      <h3>ライブラリをファイルから登録</h3>
      <form onSubmit={e => { e.preventDefault(); if (file) void action(async () => { await api('/vulnerabilities', { method: 'POST', body: { name, filename: file.name, content: await file.text() } }); setName(''); }); }} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <Input aria-label="脆弱性監視の登録名" placeholder="プロジェクト・サーバー名" value={name} maxLength={200} required onChange={e => setName(e.target.value)} style={{ maxWidth: 300 }} />
        <input aria-label="依存関係ファイル" type="file" accept=".json,.toml,.lock" required onChange={e => setFile(e.target.files?.[0] || null)} />
        <Button primary disabled={busy || !file || !name.trim()}>登録</Button>
      </form>
      <details style={{ marginTop: 16 }}><summary>Debian登録用JSONの例・API</summary><pre style={{ overflowX: 'auto' }}>{JSON.stringify({ packages: [{ ecosystem: 'Debian:12', name: 'openssl', version: '3.0.11-1~deb12u2' }] }, null, 2)}</pre><p>ソースパッケージ名・インストール済みバージョンを指定します。管理API: GET / POST /api/vulnerabilities、GET / DELETE /api/vulnerabilities/:id、POST /api/vulnerabilities/:id/scan（管理APIキーで認証）。</p></details>
      <ManualOsRegistration api={api} onRegistered={load} />
    </Panel>
    {error && <Notice bad role="alert">{error}</Notice>}
    {!projects.length && <Panel style={{ padding: 20 }}>登録された脆弱性監視はありません。</Panel>}
    {projects.map(project => <Panel key={project.id}>
      <PanelHead><div><h2>{project.name}</h2><p>{project.inventory.os ? `OS（手動登録） · ${project.inventory.os.title}` : `${project.filename} · 検査対象 ${project.inventory.packages.length}件 · 未確定 ${project.inventory.skipped.length}件`}</p></div><div style={{ display: 'flex', gap: 8 }}><Button disabled={busy} onClick={() => void action(() => api(`/vulnerabilities/${project.id}/scan`, { method: 'POST' }))}>今すぐ検査</Button><Button disabled={busy} onClick={() => { if (window.confirm(`${project.name}を削除しますか？`)) void action(() => api(`/vulnerabilities/${project.id}`, { method: 'DELETE' })); }}>削除</Button></div></PanelHead>
      <div style={{ padding: 20 }}>
        {project.error && <Notice bad role="alert">{project.error} 前回成功時の検査結果を保持しています。</Notice>}
        <p>最終検査: {project.scanned_at ? new Date(project.scanned_at).toLocaleString('ja-JP') : '未実行'} · 検知 {project.findings.length}件</p>
        {project.inventory.os && <><p style={{ overflowWrap: 'anywhere' }}>{project.inventory.os.cpeName}</p><p>OS脆弱性の候補です。更新プログラムの適用状況・ベンダーの対策情報を確認してください。</p></>}
        {!!project.inventory.skipped.length && <details><summary>未確定の依存関係（検査対象外）{project.inventory.skipped.length}件</summary><ul>{project.inventory.skipped.map((pkg, i) => <li key={i}>{pkg.name}: {pkg.version}</li>)}</ul><p>lockファイルを登録してください。Cargo.tomlの通常のバージョン指定も範囲指定として扱います。</p></details>}
        {project.scanned_at && !project.findings.length && <p>{project.inventory.os ? '選択したOS製品に一致する脆弱性候補は見つかりませんでした。' : project.inventory.skipped.length ? '検査できたパッケージで既知の脆弱性は検出されませんでした。未確定の依存関係が残っています。' : '登録バージョンで既知の脆弱性は検出されませんでした。'}</p>}
      </div>
      {!!project.findings.length && <TableWrap><Table><thead><tr><th>{project.inventory.os ? 'OS製品' : 'パッケージ'}</th><th>{project.inventory.os ? '脆弱性候補' : '脆弱性'}</th><th>深刻度</th><th>{project.inventory.os ? '対策' : '修正バージョン候補'}</th></tr></thead><tbody>{project.findings.map((f, i) => <tr key={i}><td>{f.name}@{f.version}</td><td><a href={f.url} target="_blank" rel="noreferrer">{f.id}</a><p>{f.summary}</p></td><td>{f.severity}</td><td>{project.inventory.os ? '個別アドバイザリを確認' : f.fixed.join(', ') || '情報なし'}</td></tr>)}</tbody></Table></TableWrap>}
    </Panel>)}
  </div>;
}
