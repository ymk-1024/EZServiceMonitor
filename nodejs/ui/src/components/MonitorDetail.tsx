import { useUrlState } from '../navigation';
import JsonMetrics, { JsonText, jsonValues } from './JsonMetrics';
import { fieldLabel } from './JsonFields';
import styled from '@emotion/styled';
import { Activity, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Clock3, KeyRound, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import type { CheckResult, Incident, Monitor } from '../types';
import { Badge, Button, Empty, IconButton, Mono, Muted, Notice, Panel, PanelHead, color } from '../styles';

export const dateTime = (value: string | null | undefined) => value ? new Date(value).toLocaleString('ja-JP', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '未実行';
export const statusLabel = (monitor: Monitor) => !monitor.enabled ? '停止中' : monitor.state?.status === 'up' ? '正常' : monitor.state?.status === 'down' ? '障害' : monitor.state?.status === 'warning' ? '警告' : '確認待ち';
export const tone = (monitor: Monitor) => !monitor.enabled ? 'paused' : monitor.state?.status || 'unknown';

const Section = styled.div`padding: 20px; border-top: 1px solid ${color.line}; h3 { font-size: 11px; font-weight: 600; color: ${color.muted}; margin: 0 0 14px; }`;
const MetricGrid = styled.div`
  display: grid; grid-template-columns: 1fr 1fr; padding: 20px; gap: 16px;
  > div + div { border-left: 1px solid ${color.line}; padding-left: 22px; }
  small { color: ${color.muted}; font-size: 11px; } strong { display: block; font-size: 25px; margin-top: 6px; font-weight: 550; letter-spacing: -.8px; }
  strong span { color: ${color.muted}; font-size: 11px; font-weight: 400; letter-spacing: 0; margin-left: 5px; }
`;
const ActionRow = styled.div`display: flex; align-items: center; flex-wrap: wrap; gap: 7px; padding: 0 20px 20px;`;
const Timeline = styled.div`display: flex; gap: 3px; height: 25px; margin: 14px 0 8px;`;
const Bar = styled.span<{ good: boolean }>`flex: 1; max-width: 14px; min-width: 3px; background: ${p => p.good ? '#74ad88' : '#d87869'}; border-radius: 2px;`;
const Tabs = styled.div`
  display: flex; gap: 22px; border-top: 1px solid ${color.line}; padding: 0 20px;
  button { border: 0; border-bottom: 2px solid transparent; padding: 15px 0 13px; background: none; font-size: 12px; cursor: pointer; color: ${color.muted}; }
  button[aria-selected=true] { color: ${color.ink}; border-bottom-color: #cb7746; font-weight: 600; }
`;
const LogList = styled.div`padding: 0 20px 8px; max-height: 330px; overflow-y: auto;`;
const LogRow = styled.div`
  display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 13px 0; border-top: 1px solid var(--shade-30);
  > div { min-width: 0; } small { font-size: 10px; color: ${color.muted}; display: block; margin-top: 5px; }
  p { font-size: 10px; line-height: 1.6; color: ${color.red}; margin: 6px 0 0; overflow-wrap: anywhere; }
`;
const Settings = styled.dl`
  display: grid; grid-template-columns: 1fr auto; gap: 12px; padding: 0; margin: 0; font-size: 11px;
  dt { color: ${color.muted}; } dd { margin: 0; text-align: right; }
`;

export function UptimeHistory({ results, compact = false }: { results: CheckResult[]; compact?: boolean }) {
  const values = results.slice(0, 30).reverse();
  if (!values.length) return <Muted>実行結果なし</Muted>;
  return <>
    <Timeline role="img" aria-label={`直近${values.length}回の監視結果`} style={compact ? { margin: '7px 0', height: 20 } : undefined}>
      {values.map(row => <Bar key={row.uuid} good={row.status === 'up'} title={`${dateTime(row.created_at)} · ${row.status === 'up' ? '成功' : '失敗'}`} />)}
    </Timeline>
    {!compact && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: color.muted }}><span>過去</span><span>最新</span></div>}
  </>;
}

export function ResponseChart({ results }: { results: CheckResult[] }) {
  const values = results.slice(0, 40).reverse();
  const numbers = values.map(row => row.response_time).filter((value): value is number => value !== null);
  if (!numbers.length) return <Empty style={{ minHeight: 130, padding: 20 }}><Activity /><p>データなし</p></Empty>;
  const max = Math.max(...numbers, 1);
  const x = (i: number) => 12 + i * (276 / Math.max(1, values.length - 1));
  const y = (n: number) => 90 - n / max * 64;
  const segments: string[] = [];
  let current = '';
  values.forEach((row, i) => {
    if (row.response_time === null) { if (current) segments.push(current); current = ''; }
    else current += `${current ? ' L ' : 'M '}${x(i)},${y(row.response_time)}`;
  });
  if (current) segments.push(current);
  return <div>
    <svg viewBox="0 0 300 112" width="100%" height="122" role="img" aria-label={`直近${values.length}回の応答時間、最大${max}ミリ秒`}>
      {[26, 58, 90].map(v => <line key={v} x1="12" y1={v} x2="288" y2={v} stroke="var(--shade-31)" strokeDasharray="3 4" />)}
      {segments.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--shade-33)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />)}
      {values.length === 1 && values[0].response_time !== null && <circle cx={x(0)} cy={y(values[0].response_time)} r="3" fill="var(--shade-33)" />}
      <text x="12" y="108" fill="var(--shade-32)" fontSize="9">{dateTime(values[0]?.created_at).slice(6)}</text>
      <text x="288" y="108" textAnchor="end" fill="var(--shade-32)" fontSize="9">{dateTime(values.at(-1)?.created_at).slice(6)}</text>
    </svg>
    <div style={{ display: 'flex', justifyContent: 'space-between' }}><Muted>直近 {values.length} 回</Muted><Mono>最大 {max} ms</Mono></div>
  </div>;
}

export default function MonitorDetail({ monitor, results, incidents, loading, error, busy, onEdit, onToggle, onRun, onDelete, onRotate, onRecover }: {
  monitor: Monitor | undefined; results: CheckResult[]; incidents: Incident[]; loading: boolean; error: string; busy: boolean;
  onEdit: () => void; onToggle: () => void; onRun: () => void; onDelete: () => void; onRotate: () => void; onRecover: () => void;
}) {
  const [tab, setTab] = useUrlState<'results' | 'incidents' | 'settings'>('tab', 'results', ['results', 'incidents', 'settings']);
  if (!monitor) return <Panel><PanelHead><h2>監視の詳細</h2></PanelHead><Empty><Activity /><h3>監視を選択してください</h3></Empty></Panel>;
  const successRate = results.length ? (results.filter(row => row.status === 'up').length / results.length * 100).toFixed(1) : null;
  return <Panel aria-label="監視の詳細">
    <PanelHead><div style={{ minWidth: 0 }}><Muted>{monitor.check_type === 'pull' ? <ArrowDownToLine size={12} /> : <ArrowUpFromLine size={12} />} {monitor.check_type.toUpperCase()} MONITOR</Muted><h2 style={{ marginTop: 8, fontSize: 16, overflowWrap: 'anywhere' }}>{monitor.name}</h2></div><Badge tone={tone(monitor)}>{statusLabel(monitor)}</Badge></PanelHead>
    <div style={{ padding: '15px 20px 0', fontSize: 11, color: color.muted, overflowWrap: 'anywhere', lineHeight: 1.8 }}>{monitor.check_type === 'pull' ? monitor.url : '専用 URL で稼働報告を受信'}</div>
    <MetricGrid><div><small>直近の応答時間</small><strong>{monitor.state?.response_time ?? '—'}<span>ms</span></strong></div><div><small>直近 {results.length} 回の成功率</small><strong>{successRate ?? '—'}<span>%</span></strong></div></MetricGrid>
    <ActionRow>
      {monitor.check_type === 'pull' ? <Button compact onClick={onRun} disabled={busy}><Play />手動実行</Button> : <Button compact onClick={onRotate} disabled={busy}><KeyRound />URL を再発行</Button>}
      <Button compact onClick={onToggle} disabled={busy}>{monitor.enabled ? <Pause /> : <Play />}{monitor.enabled ? '停止' : '再開'}</Button>
      <Button compact onClick={onRecover} disabled={busy || monitor.state?.status === 'up'}>手動復旧</Button>
      <IconButton compact aria-label="監視を編集" title="監視を編集" onClick={onEdit} disabled={busy}><Pencil /></IconButton>
      <IconButton compact danger aria-label="監視を削除" title="監視を削除" onClick={onDelete} disabled={busy}><Trash2 /></IconButton>
    </ActionRow>
    <Section>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}><h3 style={{ margin: 0 }}>稼働の記録</h3><Muted>過去 {Math.min(results.length, 30)} 回</Muted></div>
      {loading ? <p style={{ fontSize: 11 }}>履歴を取得中…</p> : <UptimeHistory results={results} />}
      <div style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 10, color: color.muted, marginTop: 15 }}><Clock3 size={12} />最終確認 {dateTime(monitor.state?.last_checked_at)}</div>
    </Section>
    {monitor.check_type === 'pull' && <Section><h3>応答時間</h3><ResponseChart results={results} /></Section>}
    {!!monitor.check_items.json_fields?.length && <Section><h3>JSON の記録値</h3><JsonMetrics fields={monitor.check_items.json_fields} results={results} /></Section>}
    {error && <div style={{ padding: '0 20px 16px' }}><Notice bad role="alert"><AlertTriangle />{error}</Notice></div>}
    <Tabs role="tablist" aria-label="監視履歴">
      {([['results', '実行結果'], ['incidents', '障害履歴'], ['settings', '設定']] as const).map(([id, label]) => <button key={id} id={`tab-${id}`} role="tab" aria-selected={tab === id} aria-controls="monitor-tab-panel" onClick={() => setTab(id)}>{label}</button>)}
    </Tabs>
    <div id="monitor-tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === 'settings' ? <Section style={{ borderTop: 0 }}><Settings>
        <dt>監視間隔 / 受信期限</dt><dd>{monitor.interval} 秒</dd><dt>タイムアウト</dt><dd>{monitor.timeout_ms} ms</dd>
        {monitor.check_type === 'pull' && <><dt>応答時間の警告しきい値</dt><dd>{monitor.response_time_warning_ms ? `${monitor.response_time_warning_ms} ms` : '無効'}</dd></>}
        <dt>警告しきい値</dt><dd>{monitor.warning_threshold ? `${monitor.warning_threshold} 回` : '無効'}</dd><dt>障害 / 復旧しきい値</dt><dd>{monitor.failure_threshold} 回 / {monitor.recovery_threshold} 回</dd>
        <dt>障害 → 警告（連続成功）</dt><dd>{monitor.warning_return_threshold} 回</dd>
        <dt>警告の最小判定回数</dt><dd>{monitor.warning_hold_count} 回</dd>
        <dt>復旧確認中 → 障害（連続失敗）</dt><dd>{monitor.relapse_threshold} 回</dd>
        {monitor.state?.manually_recovered_at && <><dt>最終手動復旧</dt><dd>{dateTime(monitor.state.manually_recovered_at)}</dd></>}
        <dt>保存期間</dt><dd>{monitor.retention_days === 0 ? '無期限' : `${monitor.retention_days} 日`}</dd>
        <dt>登録日時</dt><dd>{dateTime(monitor.created_at)}</dd>
        {monitor.check_type === 'pull' && <><dt>リクエスト</dt><dd>{monitor.request_method}</dd><dt>期待する HTTP 応答</dt><dd>{monitor.check_items.expected_status ?? '200 ～ 299'}</dd></>}
      </Settings></Section> : <LogList>
        {loading ? <Empty style={{ minHeight: 100 }}>読み込み中…</Empty> : tab === 'results' ? results.length ? results.map(row => <LogRow key={row.uuid}><div><Badge tone={row.status}>{row.status === 'up' ? '成功' : '失敗'}</Badge><small>{dateTime(row.created_at)}</small>{row.error_message && <p>{row.error_message}</p>}{jsonValues(row).map(value => <small key={JSON.stringify(value.path)} style={{ overflowWrap: 'anywhere' }}>{fieldLabel(monitor.check_items.json_fields?.find(field => JSON.stringify(field.path) === JSON.stringify(value.path)) || value)}: {value.value === null ? '未取得（欠損・型不一致）' : typeof value.value === 'string' ? <JsonText value={value.value} /> : String(value.value)}</small>)}</div><div style={{ textAlign: 'right' }}><Mono>{row.response_time === null ? '—' : `${row.response_time} ms`}</Mono>{row.response_code !== null && <small>HTTP {row.response_code}</small>}</div></LogRow>) : <Empty style={{ minHeight: 130 }}><p>実行結果なし</p></Empty>
          : incidents.length ? incidents.map(row => <LogRow key={row.uuid}><div><Badge tone={row.resolved_at ? 'up' : 'down'}>{row.resolved_at ? '復旧済み' : '発生中'}</Badge><small>開始 {dateTime(row.started_at)}</small>{row.resolved_at && <small>復旧 {dateTime(row.resolved_at)}</small>}<p style={{ color: color.muted }}>{row.cause}</p></div></LogRow>) : <Empty style={{ minHeight: 130 }}><p>障害履歴はありません。</p></Empty>}
      </LogList>}
    </div>
  </Panel>;
}
