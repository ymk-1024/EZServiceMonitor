import WolClient from './components/WolClient';
import Vulnerabilities from './components/Vulnerabilities';
import Settings from './components/Settings';
import { useTheme } from './theme';
import { setUrlValues, useUrlBoolean, useUrlState } from './navigation';
import Dashboard from './components/Dashboard';
import { useEffect, useMemo, useState } from 'react';
import styled from '@emotion/styled';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, Check, ChevronRight, CircleCheck, Clock3, KeyRound, LayoutDashboard, Pause, Plus, Power, Radio, RefreshCw, Search, Server, Settings2, ShieldAlert, X } from 'lucide-react';
import { createApi, errorMessage } from './api';
import type { CheckResult, Incident, Monitor, MonitorInput } from './types';
import { Badge, Button, Empty, IconButton, Input, Mono, Notice, Panel, PanelHead, Select, Table, TableWrap, color } from './styles';
import { ConfirmDialog, MonitorForm, PushUrlDialog } from './components/Dialogs';
import MonitorDetail, { dateTime, statusLabel, tone } from './components/MonitorDetail';

const Frame = styled.div`display: flex; min-height: 100dvh; @media(max-width: 760px) { flex-direction: column; }`;
const Sidebar = styled.aside`
  width: 218px; position: fixed; inset: 0 auto 0 0; background: var(--sidebar-bg); color: var(--sidebar-ink); display: flex; flex-direction: column; padding: 32px 18px 22px; z-index: 10;
  @media(max-width: 1100px) { width: 184px; padding-inline: 12px; }
  @media(max-width: 760px) { position: relative; inset: auto; width: 100%; padding: 16px 18px; flex-direction: row; align-items: center; gap: 15px; flex-wrap: wrap; }
`;
const Brand = styled.div`
  display: flex; align-items: center; gap: 10px; padding: 0 10px; color: #fff; font-size: 20px; font-weight: 650; letter-spacing: -.8px;
  > img { width: 36px; height: 36px; object-fit: contain; flex-shrink: 0; }
  small { color: var(--sidebar-subtle); font-size: 9px; display: block; letter-spacing: 1.7px; margin-top: 3px; font-weight: 400; }
`;
const NavLabel = styled.p`font-size: 9px; color: var(--sidebar-label); letter-spacing: 1.6px; padding: 0 12px; margin: 46px 0 13px; @media(max-width: 760px) { display: none; }`;
const NavButton = styled.button<{ active?: boolean }>`
  width: 100%; display: flex; align-items: center; gap: 10px; border: 0; padding: 13px 12px; border-radius: 6px; cursor: pointer;
  background: ${p => p.active ? 'var(--sidebar-active)' : 'none'}; color: ${p => p.active ? 'var(--sidebar-active-ink)' : 'var(--sidebar-muted)'}; font-size: 12px; text-align: left; margin-bottom: 5px;
  svg { width: 16px; height: 16px; } &:hover { background: var(--sidebar-hover); }
  b { margin-left: auto; font-size: 10px; padding: 2px 6px; background: var(--sidebar-badge); border-radius: 4px; font-weight: 500; }
  @media(max-width: 760px) { width: auto; padding: 10px; margin: 0; span { display: none; } b { display: none; } }
`;
const Workspace = styled.div`margin-left: 218px; flex: 1; min-width: 0; @media(max-width: 1100px) { margin-left: 184px; } @media(max-width: 760px) { margin-left: 0; }`;
const Topbar = styled.header`
  display: flex; align-items: center; justify-content: space-between; padding: 0 34px; height: 68px; border-bottom: 1px solid ${color.line}; background: var(--shade-0);
  @media(max-width: 760px) { padding: 0 20px; height: 55px; }
`;
const Main = styled.main`padding: 34px; max-width: 1720px; margin: auto; @media(max-width: 1100px) { padding: 26px; } @media(max-width: 760px) { padding: 24px 16px; }`;
const PageHeading = styled.div`
  display: flex; justify-content: space-between; align-items: center; gap: 18px; margin-bottom: 28px;
  h1 { font-size: 27px; font-weight: 650; letter-spacing: -1px; margin: 8px 0 10px; }
  p { color: ${color.muted}; font-size: 12px; margin: 0; line-height: 1.8; }
  @media(max-width: 760px) { align-items: flex-start; h1 { font-size: 23px; } > div:last-child { flex-wrap: wrap; justify-content: flex-end; } }
`;
const Stats = styled.div`display: grid; grid-template-columns: repeat(5, 1fr); gap: 16px; margin-bottom: 26px; @media(max-width: 900px) { grid-template-columns: repeat(2, 1fr); gap: 10px; }`;
const Stat = styled(Panel)<{ accent?: string }>`
  padding: 19px 20px; position: relative; overflow: hidden;
  > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11px; color: ${color.muted}; }
  svg { width: 15px; height: 15px; color: ${p => p.accent || '#859279'}; }
  strong { display: block; font-size: 33px; font-weight: 550; letter-spacing: -1px; margin-top: 9px; line-height: 1.2; }
  p { font-size: 10px; color: ${color.muted}; margin: 11px 0 0; }
  &::after { position: absolute; content: ''; width: 3px; height: 28px; left: 0; top: 20px; border-radius: 0 3px 3px 0; background: ${p => p.accent || '#929e81'}; }
`;
const Columns = styled.div`display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 22px; align-items: start; @media(min-width: 1550px) { grid-template-columns: minmax(0, 1fr) 390px; } @media(max-width: 1190px) { grid-template-columns: minmax(0, 1fr); }`;
const Toolbar = styled.div`
  display: flex; gap: 12px; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid ${color.line}; flex-wrap: wrap;
  > label { flex: 1; min-width: 160px; max-width: 280px; position: relative; }
  > label svg { position: absolute; left: 10px; top: 12px; width: 14px; height: 14px; color: #92a08e; }
  input { padding-left: 32px; min-height: 37px; font-size: 11px; background: var(--shade-1); }
`;
const FilterTabs = styled.div`
  display: flex; gap: 3px; padding: 3px; border: 1px solid ${color.line}; background: var(--shade-2); border-radius: 6px;
  button { padding: 5px 9px; font-size: 10px; cursor: pointer; border: 0; background: none; border-radius: 4px; color: ${color.muted}; }
  button[aria-pressed=true] { color: ${color.ink}; background: var(--surface); box-shadow: 0 1px 3px #2c3b2010; }
`;
const MonitorRow = styled.tr<{ selected: boolean }>`
  background: ${p => p.selected ? 'var(--shade-3)' : 'var(--surface)'}; &:hover { background: var(--shade-4); }
  td:first-of-type { border-left: 3px solid ${p => p.selected ? '#bd8a5b' : 'transparent'}; padding-left: 17px; }
`;
const MonitorTable = styled(Table)`
  @media(max-width: 480px) {
    th:nth-of-type(3), td:nth-of-type(3) { display: none; }
    th:first-of-type, td:first-of-type { width: 65%; }
    td { padding-top: 17px; padding-bottom: 17px; }
  }
`;
const RowTitle = styled.button`
  background: none; border: 0; padding: 0; display: flex; align-items: center; gap: 10px; text-align: left; cursor: pointer; max-width: 100%; color: inherit;
  > span:first-of-type { display: grid; place-items: center; background: var(--shade-5); border: 1px solid var(--shade-6); width: 32px; height: 32px; border-radius: 7px; flex-shrink: 0; }
  svg { width: 15px; height: 15px; color: #869576; }
  strong { font-size: 12px; font-weight: 600; display: block; overflow-wrap: anywhere; }
  small { font-size: 9px; letter-spacing: .7px; margin-top: 4px; }
`;
const ListFooter = styled.div`display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 16px 20px; border-top: 1px solid ${color.line}; font-size: 10px; color: ${color.muted};`;
const Toast = styled.div<{ bad: boolean }>`
  position: fixed; bottom: 24px; right: 24px; z-index: 50; max-width: min(460px, calc(100vw - 32px)); padding: 14px 16px; background: var(--surface);
  border: 1px solid ${p => p.bad ? '#e4c2b9' : '#d1ddcb'}; border-left: 3px solid ${p => p.bad ? color.red : color.green};
  border-radius: 8px; box-shadow: 0 6px 30px #263d1c18; display: flex; gap: 10px; align-items: center; font-size: 12px; line-height: 1.8;
  > svg { width: 16px; height: 16px; color: ${p => p.bad ? color.red : color.green}; flex-shrink: 0; }
`;

export default function App() {
  const [theme, toggleTheme] = useTheme();
  const [key, setKey] = useState('');
  const api = useMemo(() => createApi(key), [key]);
  const [page, setPage] = useUrlState<'dashboard' | 'monitors' | 'incidents' | 'settings' | 'vulnerabilities' | 'wolClient'>('page', 'dashboard', ['dashboard', 'monitors', 'incidents', 'settings', 'vulnerabilities', 'wolClient']);
  const showMonitorActions = page === 'dashboard' || page === 'monitors' || page === 'incidents';
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [selectedId, setSelectedId] = useUrlState<string>('monitor', '');
  const selected = monitors.find(row => row.uuid === selectedId);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [updated, setUpdated] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useUrlBoolean('refresh', true);
  const [epoch, setEpoch] = useState(0);
  const [query, setQuery] = useUrlState<string>('q', '');
  const [kind, setKind] = useUrlState<'all' | 'pull' | 'push'>('type', 'all', ['all', 'pull', 'push']);
  const [filterStatus, setFilterStatus] = useUrlState<string>('status', 'all', ['all', 'up', 'warning', 'down', 'unknown', 'paused']);
  const [results, setResults] = useState<CheckResult[]>([]);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [allIncidents, setAllIncidents] = useState<Incident[]>([]);
  const [incidentError, setIncidentError] = useState('');
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const [legacyConnection] = useUrlBoolean('connection');
  const [legacyDiscord] = useUrlBoolean('discord');
  useEffect(() => {
    if (legacyConnection || legacyDiscord) setUrlValues({ page: 'settings', connection: null, discord: null }, true);
  }, [legacyConnection, legacyDiscord]);
  const [editorId, setEditorId] = useUrlState<string>('edit', '');
  const editor = editorId === 'new' ? 'new' : monitors.find(monitor => monitor.uuid === editorId) || null;
  const setEditor = (value: Monitor | 'new' | null) => setEditorId(value === 'new' ? 'new' : value?.uuid || '');
  const [pushSecret, setPushSecret] = useState<string | null>(null);
  const [pushVisible, setPushVisible] = useUrlBoolean('push-url');
  const pushUrl = pushVisible ? pushSecret : null;
  function setPushUrl(value: string | null) { if (value) setPushSecret(value); setPushVisible(!!value); }
  const [confirmKind, setConfirmKind] = useUrlState<'delete' | 'rotate' | ''>('confirm', '', ['', 'delete', 'rotate']);
  const [confirmId, setConfirmId] = useUrlState<string>('confirm-monitor', '');
  const confirmMonitor = monitors.find(monitor => monitor.uuid === confirmId);
  const confirm = confirmKind && confirmMonitor ? { kind: confirmKind, monitor: confirmMonitor } : null;
  function setConfirm(value: { kind: 'delete' | 'rotate'; monitor: Monitor } | null) { setConfirmKind(value?.kind || ''); setConfirmId(value?.monitor.uuid || ''); }
  const [confirmError, setConfirmError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    setLoading(true);
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const data = await api<Monitor[]>('/monitors', { signal: controller.signal });
        if (controller.signal.aborted) return;
        setMonitors(data); setLoadError(''); setUpdated(new Date().toISOString());
        const currentId = new URLSearchParams(window.location.search).get('monitor');
        if (!currentId && data[0]) setUrlValues({ monitor: data[0].uuid }, true);
      } catch (error) { if (!controller.signal.aborted) setLoadError(errorMessage(error)); }
      finally { if (!controller.signal.aborted) setLoading(false); pending = false; }
    }
    void load();
    const timer = autoRefresh ? window.setInterval(() => { if (!document.hidden) void load(); }, 5000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [api, epoch, autoRefresh]);

  useEffect(() => {
    setResults([]); setIncidents([]); setDetailError('');
    if (!selectedId) return;
    const controller = new AbortController();
    let pending = false;
    setDetailLoading(true);
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const [checks, history] = await Promise.all([
          api<CheckResult[]>(`/monitors/${selectedId}/results?limit=100`, { signal: controller.signal }),
          api<Incident[]>(`/monitors/${selectedId}/incidents?limit=100`, { signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) { setResults(checks); setIncidents(history); setDetailError(''); }
      } catch (error) { if (!controller.signal.aborted) setDetailError(errorMessage(error)); }
      finally { if (!controller.signal.aborted) setDetailLoading(false); pending = false; }
    }
    void load();
    const timer = autoRefresh ? window.setInterval(() => { if (!document.hidden) void load(); }, 5000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [api, selectedId, epoch, autoRefresh]);

  const monitorIds = monitors.map(row => row.uuid).join(',');
  useEffect(() => {
    if (page !== 'incidents') return;
    const ids = monitorIds ? monitorIds.split(',') : [];
    const controller = new AbortController();
    let pending = false;
    setIncidentsLoading(true);
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const histories = await Promise.all(ids.map(id => api<Incident[]>(`/monitors/${id}/incidents?limit=100`, { signal: controller.signal })));
        if (!controller.signal.aborted) {
          setAllIncidents(histories.flat().sort((a, b) => b.started_at.localeCompare(a.started_at)));
          setIncidentError('');
        }
      } catch (error) { if (!controller.signal.aborted) setIncidentError(errorMessage(error)); }
      finally { if (!controller.signal.aborted) setIncidentsLoading(false); pending = false; }
    }
    void load();
    const timer = autoRefresh ? window.setInterval(() => { if (!document.hidden) void load(); }, 5000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [api, monitorIds, page, epoch, autoRefresh]);

  useEffect(() => {
    if (!toast || toast.bad) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function save(input: MonitorInput) {
    const saved = await api<Monitor>(editor && editor !== 'new' ? `/monitors/${editor.uuid}` : '/monitors', { method: editor === 'new' ? 'POST' : 'PATCH', body: input });
    setPage('monitors'); setEditor(null); setSelectedId(saved.uuid); setEpoch(n => n + 1);
    setToast({ text: '監視を保存しました。', bad: false });
    if (saved.push_url) setPushUrl(saved.push_url);
  }
  async function action(task: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    try { await task(); setEpoch(n => n + 1); setToast({ text: success, bad: false }); }
    catch (error) { setToast({ text: errorMessage(error), bad: true }); }
    finally { setBusy(false); }
  }
  async function confirmAction() {
    if (!confirm || busy) return;
    setBusy(true); setConfirmError('');
    try {
      if (confirm.kind === 'delete') {
        await api(`/monitors/${confirm.monitor.uuid}`, { method: 'DELETE' });
        if (selectedId === confirm.monitor.uuid) setSelectedId('');
        setToast({ text: '監視を削除しました。', bad: false });
      } else {
        const data = await api<{ push_url: string }>(`/monitors/${confirm.monitor.uuid}/push-url`, { method: 'POST' });
        setPushUrl(data.push_url);
      }
      setConfirm(null); setEpoch(n => n + 1);
    } catch (error) { setConfirmError(errorMessage(error)); } finally { setBusy(false); }
  }
  function openConfirm(type: 'delete' | 'rotate') {
    if (selected) { setConfirm({ kind: type, monitor: selected }); setConfirmError(''); }
  }

  const counts = {
    up: monitors.filter(m => m.enabled && m.state?.status === 'up').length,
    warning: monitors.filter(m => m.enabled && m.state?.status === 'warning').length,
    down: monitors.filter(m => m.enabled && m.state?.status === 'down').length,
    paused: monitors.filter(m => !m.enabled).length,
    unknown: monitors.filter(m => m.enabled && (!m.state || m.state.status === 'unknown')).length,
  };
  const visible = monitors.filter(m => (kind === 'all' || m.check_type === kind)
    && (filterStatus === 'all' || tone(m) === filterStatus)
    && `${m.name} ${m.url || ''}`.toLowerCase().includes(query.toLowerCase()));

  return <Frame>
    <Sidebar>
      <Brand><img src="/app/service-icon.png" alt="" width={36} height={36} /><div>EZ Monitor</div></Brand>
      <NavLabel>WORKSPACE</NavLabel>
      <nav aria-label="メインナビゲーション" style={{ display: 'contents' }}>
        <NavButton active={page === 'dashboard'} onClick={() => setPage('dashboard')} aria-current={page === 'dashboard' ? 'page' : undefined} aria-label="監視ダッシュボード" title="監視ダッシュボード"><LayoutDashboard /><span>ダッシュボード</span></NavButton>
        <NavButton active={page === 'monitors'} onClick={() => setPage('monitors')} aria-current={page === 'monitors' ? 'page' : undefined} aria-label="監視管理" title="監視管理"><Server /><span>監視管理</span><b>{monitors.length}</b></NavButton>
        <NavButton active={page === 'incidents'} onClick={() => setPage('incidents')} aria-current={page === 'incidents' ? 'page' : undefined} title="インシデント"><ShieldAlert /><span>インシデント</span>{counts.down > 0 && <b>{counts.down}</b>}</NavButton>
        <NavButton active={page === 'vulnerabilities'} onClick={() => setPage('vulnerabilities')} aria-current={page === 'vulnerabilities' ? 'page' : undefined} title="脆弱性監視"><ShieldAlert /><span>脆弱性監視</span></NavButton>
        <NavButton active={page === 'wolClient'} onClick={() => setPage('wolClient')} aria-current={page === 'wolClient' ? 'page' : undefined} title="wolClient" aria-label="wolClient"><Power /><span>wolClient</span></NavButton>
        <NavButton active={page === 'settings'} onClick={() => setPage('settings')} aria-current={page === 'settings' ? 'page' : undefined} title="設定" aria-label="設定"><Settings2 /><span>設定</span></NavButton>
      </nav>
    </Sidebar>
    <Workspace>
      <Topbar><div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 11 }}><span style={{ color: color.muted }}>ワークスペース</span><ChevronRight size={12} /><span>{page === 'wolClient' ? 'wolClient' : page === 'vulnerabilities' ? '脆弱性監視' : page === 'dashboard' ? 'ダッシュボード' : page === 'monitors' ? '監視管理' : page === 'settings' ? '設定' : 'インシデント'}</span></div></Topbar>
      <Main>
        <PageHeading><div><h1>{page === 'wolClient' ? 'wolClient' : page === 'dashboard' ? '監視ダッシュボード' : page === 'monitors' ? '監視管理' : page === 'settings' ? '設定' : 'インシデント'}</h1></div>{showMonitorActions && <div style={{ display: 'flex', gap: 9 }}><IconButton aria-label="最新の状態に更新" title="最新の状態に更新" onClick={() => setEpoch(n => n + 1)} disabled={loading}><RefreshCw /></IconButton><Button primary onClick={() => setEditor('new')}><Plus />監視を追加</Button></div>}</PageHeading>
        {loadError && page !== 'settings' && page !== 'wolClient' && <div style={{ marginBottom: 20 }}><Notice bad role="alert"><AlertTriangle /><div>{loadError}{updated && <div>最終取得時点のデータを表示しています。</div>}<Button compact style={{ marginTop: 8 }} onClick={() => setPage('settings')}>接続設定を開く</Button></div></Notice></div>}
        {(page === 'monitors' || page === 'incidents') && <Stats>
          <Stat><div>すべての監視<Server /></div><strong>{updated ? monitors.length : '—'}</strong><p>Pull {monitors.filter(m => m.check_type === 'pull').length} / Push {monitors.filter(m => m.check_type === 'push').length}</p></Stat>
          <Stat accent="#71a887"><div>正常に稼働<CircleCheck /></div><strong>{updated ? counts.up : '—'}</strong></Stat>
          <Stat accent="#d3a448"><div>警告<AlertTriangle /></div><strong>{updated ? counts.warning : '—'}</strong></Stat>
          <Stat accent={counts.down ? '#d26f5f' : '#b3bba9'}><div>障害を検知<ShieldAlert /></div><strong>{updated ? counts.down : '—'}</strong></Stat>
          <Stat accent="#b1ac8c"><div>停止中 / 確認待ち<Clock3 /></div><strong>{updated ? counts.paused + counts.unknown : '—'}</strong><p>停止 {counts.paused} / 初回確認待ち {counts.unknown}</p></Stat>
        </Stats>}
        {page === 'wolClient' ? <WolClient api={api} /> : page === 'vulnerabilities' ? <Vulnerabilities api={api} /> : page === 'settings' ? <Settings api={api} currentKey={key} onSaveKey={value => { setKey(value); setEpoch(n => n + 1); }} theme={theme} onToggleTheme={toggleTheme} autoRefresh={autoRefresh} onAutoRefresh={() => setAutoRefresh(value => !value)} /> : page === 'dashboard' ? <Dashboard monitors={monitors} api={api} epoch={epoch} autoRefresh={autoRefresh} onAutoRefresh={() => setAutoRefresh(value => !value)} ready={!!updated && !loadError} onManage={id => { if (id) setSelectedId(id); setPage('monitors'); }} /> : page === 'monitors' ? <Columns>
          <Panel>
            <PanelHead><div><h2>監視一覧 <span style={{ color: color.muted, fontSize: 11, marginLeft: 6 }}>{monitors.length}</span></h2></div><Button compact aria-pressed={autoRefresh} onClick={() => setAutoRefresh(v => !v)}>{autoRefresh ? <Radio /> : <Pause />}{autoRefresh ? '自動更新中' : '自動更新オフ'}</Button></PanelHead>
            <Toolbar><label><Search /><Input aria-label="監視を検索" value={query} onChange={e => setQuery(e.target.value)} placeholder="監視名・URL で検索" /></label><FilterTabs aria-label="監視タイプで絞り込み">{(['all', 'pull', 'push'] as const).map(value => <button key={value} onClick={() => setKind(value)} aria-pressed={kind === value}>{value === 'all' ? 'すべて' : value.toUpperCase()}</button>)}</FilterTabs><Select aria-label="状態で絞り込み" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}><option value="all">すべての状態</option><option value="up">正常</option><option value="warning">警告</option><option value="down">障害</option><option value="unknown">確認待ち</option><option value="paused">停止中</option></Select></Toolbar>
            {!updated && loading ? <Empty><RefreshCw /><h3>監視を読み込んでいます</h3></Empty> : !monitors.length ? <Empty><Server /><h3>{loadError ? '接続を確認してください' : '最初の監視を追加しましょう'}</h3><Button primary onClick={() => loadError ? setPage('settings') : setEditor('new')}>{loadError ? <KeyRound /> : <Plus />}{loadError ? '接続設定' : '監視を追加'}</Button></Empty>
              : !visible.length ? <Empty><Search /><h3>条件に一致する監視がありません</h3><Button compact onClick={() => { setQuery(''); setKind('all'); setFilterStatus('all'); }}>絞り込みを解除</Button></Empty>
              : <TableWrap><MonitorTable aria-label="監視一覧"><thead><tr><th>サービス / 監視方式</th><th>状態</th><th>応答時間</th><th aria-label="詳細" /></tr></thead><tbody>{visible.map(monitor => <MonitorRow key={monitor.uuid} selected={monitor.uuid === selectedId}>
                <td><RowTitle onClick={() => setSelectedId(monitor.uuid)} aria-label={`${monitor.name}の詳細`} aria-pressed={monitor.uuid === selectedId}><span>{monitor.check_type === 'pull' ? <ArrowDownToLine /> : <ArrowUpFromLine />}</span><span><strong>{monitor.name}</strong><small>{monitor.check_type.toUpperCase()} · {monitor.interval}s</small></span></RowTitle></td>
                <td><Badge tone={tone(monitor)}>{statusLabel(monitor)}</Badge></td><td><Mono>{monitor.state?.response_time === null || monitor.state?.response_time === undefined ? '—' : `${monitor.state.response_time} ms`}</Mono><small>{monitor.state?.last_checked_at ? new Date(monitor.state.last_checked_at).toLocaleTimeString('ja-JP', { hour12: false }) : '未実行'}</small></td><td style={{ paddingLeft: 0, paddingRight: 15 }}><button aria-label={`${monitor.name}を選択`} onClick={() => setSelectedId(monitor.uuid)} style={{ border: 0, padding: 0, background: 'none', cursor: 'pointer', color: color.muted }}><ChevronRight size={14} /></button></td>
              </MonitorRow>)}</tbody></MonitorTable></TableWrap>}
            <ListFooter><span>{visible.length} / {monitors.length} 件表示</span><span>{loadError ? '接続エラー' : <>最終更新 {updated ? new Date(updated).toLocaleTimeString('ja-JP', { hour12: false }) : '—'}</>}</span></ListFooter>
          </Panel>
          <MonitorDetail monitor={selected} results={results} incidents={incidents} loading={detailLoading} error={detailError} busy={busy || !!loadError}
            onRecover={() => selected && void action(() => api(`/monitors/${selected.uuid}/recover`, { method: 'POST' }), '手動で復旧しました。')}
            onEdit={() => selected && setEditor(selected)} onDelete={() => openConfirm('delete')} onRotate={() => openConfirm('rotate')}
            onToggle={() => selected && void action(() => api(`/monitors/${selected.uuid}`, { method: 'PATCH', body: { enabled: !selected.enabled } }), selected.enabled ? '監視を停止しました。' : '監視を再開しました。')}
            onRun={() => selected && void action(() => api(`/monitors/${selected.uuid}/run`, { method: 'POST' }), '監視を実行しました。')} />
        </Columns> : <Panel>
          <PanelHead><div><h2>障害・復旧の履歴</h2></div><Badge tone={allIncidents.some(row => !row.resolved_at) ? 'down' : 'up'}>{allIncidents.filter(row => !row.resolved_at).length} 件発生中</Badge></PanelHead>
          {incidentError && <div style={{ padding: 20 }}><Notice bad role="alert"><AlertTriangle />{incidentError}</Notice></div>}
          {incidentsLoading ? <Empty>障害履歴を取得中…</Empty> : !allIncidents.length ? <Empty><CircleCheck /><h3>障害履歴はありません</h3></Empty> : <TableWrap><Table aria-label="障害履歴"><thead><tr><th>サービス</th><th>状態</th><th>発生日時</th><th>復旧日時</th><th>原因</th></tr></thead><tbody>{allIncidents.map(row => <tr key={row.uuid}><td><button style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left', fontSize: 12 }} onClick={() => { setSelectedId(row.check_uuid); setPage('monitors'); }}>{monitors.find(m => m.uuid === row.check_uuid)?.name || '削除された監視'} <ArrowUpRight size={12} /></button></td><td><Badge tone={row.resolved_at ? 'up' : 'down'}>{row.resolved_at ? '復旧済み' : '発生中'}</Badge></td><td><Mono>{dateTime(row.started_at)}</Mono></td><td><Mono>{row.resolved_at ? dateTime(row.resolved_at) : '—'}</Mono></td><td style={{ maxWidth: 300, overflowWrap: 'anywhere' }}>{row.cause || '—'}</td></tr>)}</tbody></Table></TableWrap>}
        </Panel>}
      </Main>
    </Workspace>
    {editor && <MonitorForm key={editorId} monitor={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} onSave={save} onPreview={input => api<{ json: unknown }>('/monitors/preview', { method: 'POST', body: input })} />}
    {confirm && <ConfirmDialog title={confirm.kind === 'delete' ? '監視を削除しますか？' : 'Push URL を再発行しますか？'} text={confirm.monitor.name} label={confirm.kind === 'delete' ? '監視を削除' : '再発行する'} danger={confirm.kind === 'delete'} busy={busy} error={confirmError} onClose={() => setConfirm(null)} onConfirm={() => void confirmAction()} />}
    {pushUrl && <PushUrlDialog url={pushUrl} onClose={() => setPushUrl(null)} />}
    {toast && <Toast bad={toast.bad} role={toast.bad ? 'alert' : 'status'}>{toast.bad ? <AlertTriangle /> : <Check />}<span>{toast.text}</span><IconButton compact aria-label="通知を閉じる" onClick={() => setToast(null)} style={{ border: 0, marginLeft: 8 }}><X /></IconButton></Toast>}
  </Frame>;
}
