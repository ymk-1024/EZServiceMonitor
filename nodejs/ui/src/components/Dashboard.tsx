import { useUrlBoolean, useUrlState } from '../navigation';
import GroupedGraphs from './GroupedGraphs';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import styled from '@emotion/styled';
import { Grip, LayoutDashboard, Plus, Settings2, X, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import type { CheckResult, JsonField, Monitor } from '../types';
import { errorMessage } from '../api';
import { Badge, Button, Empty, Field, Input, IconButton, Muted, Notice, Panel, Select, color } from '../styles';
import { Dialog } from './Dialogs';
import { dateTime, ResponseChart, UptimeHistory, statusLabel, tone } from './MonitorDetail';
import JsonMetrics, { jsonValues } from './JsonMetrics';
import Tachometer from './Tachometer';
import { fieldLabel } from './JsonFields';

type Source = { monitorId: string; field?: JsonField };
const sourceKey = (source: Source) => JSON.stringify([source.monitorId, source.field?.path]);
type Card = { display?: 'graph' | 'gauge'; gaugeMin?: number; gaugeMax?: number; extras?: Source[]; id: string; monitorId: string; kind: 'status' | 'response' | 'uptime' | 'json'; field?: JsonField; x: number; y: number; w: number; h: number };
const storageKey = 'ez-monitor.dashboard.v1';
const overlap = (a: Card, b: Card) => a.id !== b.id && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const fits = (card: Card, cards: Card[]) => !cards.some(other => overlap(card, other));
function loadCards(): Card[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (!Array.isArray(saved)) return [];
    const cards: Card[] = [];
    for (const card of saved.slice(0, 60)) {
      if (!card || typeof card.id !== 'string' || typeof card.monitorId !== 'string' || !['status', 'response', 'uptime', 'json'].includes(card.kind)
        || !['x', 'y', 'w', 'h'].every(key => Number.isInteger(card[key])) || card.x < 0 || card.y < 0 || card.y > 1000
        || card.w < 3 || card.w > 12 || card.h < 1 || card.h > 12 || card.x + card.w > 12
        || cards.some(other => other.id === card.id) || !fits(card, cards)) continue;
      if (card.kind === 'json' && (!card.field || !Array.isArray(card.field.path) || card.field.path.some((key: unknown) => typeof key !== 'string') || !['number', 'string', 'boolean'].includes(card.field.type))) continue;
      if (card.extras !== undefined && (!Array.isArray(card.extras) || card.extras.length > 15 || card.extras.some((source: Source) =>
        !source || typeof source.monitorId !== 'string' || (card.kind === 'json' && (!source.field || source.field.type !== 'number' || !Array.isArray(source.field.path) || source.field.path.some(key => typeof key !== 'string')))))) continue;
      cards.push(card);
    }
    return cards;
  } catch { return []; }
}
const Board = styled.div<{ editing: boolean }>`
  display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: 80px; gap: 16px;
  min-height: 480px; align-content: start; border-radius: 10px;
  background: ${p => p.editing ? 'radial-gradient(var(--shade-34) 1px, transparent 1px)' : 'transparent'}; background-size: 16px 16px;
  @media(max-width: 760px) { display: flex; flex-direction: column; min-height: 0; }
`;
const Tile = styled(Panel)<{ cardHeight: number }>`
  display: flex; flex-direction: column; position: relative; overflow: hidden;
  > [role=toolbar] { display: flex; align-items: center; justify-content: end; gap: 8px; padding: 4px 8px; flex-shrink: 0; }
  @media(max-width: 760px) { min-height: 80px; height: ${p => p.cardHeight * 96 - 16}px; flex-shrink: 0; }
`;
const Handle = styled(IconButton)`
  touch-action: none; cursor: grab; &:active { cursor: grabbing; }
  @media(max-width: 760px) { display: none; }
`;
const Resize = styled(Handle)`position: absolute; bottom: 3px; right: 3px; padding: 3px; min-height: 23px; min-width: 23px; cursor: nwse-resize; border: 0; background: var(--shade-22);`;
const Controls = styled.div`display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 20px;`;

export default function Dashboard({ monitors, api, epoch, autoRefresh, onAutoRefresh, onManage, ready }: {
  monitors: Monitor[]; api: <T>(path: string, options?: { signal?: AbortSignal }) => Promise<T>; epoch: number;
  autoRefresh: boolean; onAutoRefresh: () => void; onManage: (id?: string) => void; ready: boolean;
}) {
  const [cards, setCards] = useState<Card[]>(loadCards);
  const [editing, setEditing] = useUrlBoolean('layout');
  const [adding, setAdding] = useUrlBoolean('card-dialog');
  const [monitorId, setMonitorId] = useUrlState<string>('card-monitor', '');
  const [kind, setKind] = useUrlState<Card['kind']>('card-kind', 'status', ['status', 'uptime', 'response', 'json']);
  const [display, setDisplay] = useUrlState<'graph' | 'gauge'>('card-display', 'graph', ['graph', 'gauge']);
  const [gaugeMin, setGaugeMin] = useUrlState<string>('card-min', '0');
  const [gaugeMax, setGaugeMax] = useUrlState<string>('card-max', '100');
  const [fieldIndex, setFieldIndex] = useUrlState<string>('card-field', '0');
  const [extraQuery, setExtraQuery] = useUrlState<string>('card-series', '');
  const extras: Source[] = (() => { try { const parsed = JSON.parse(extraQuery || '[]'); return Array.isArray(parsed) ? parsed.slice(0, 15).filter(source => source && typeof source.monitorId === 'string' && (!source.field || (Array.isArray(source.field.path) && source.field.path.every((key: unknown) => typeof key === 'string') && ['number', 'string', 'boolean'].includes(source.field.type)))) : []; } catch { return []; } })();
  function setExtras(value: Source[] | ((current: Source[]) => Source[])) { const next = typeof value === 'function' ? value(extras) : value; setExtraQuery(next.length ? JSON.stringify(next.map(source => ({ monitorId: source.monitorId, ...(source.field ? { field: { path: source.field.path, type: source.field.type } } : {}) }))) : ''); }
  const [editingCard, setEditingCard] = useUrlState<string>('card-edit', '');
  const [history, setHistory] = useState<Record<string, CheckResult[]>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [storageError, setStorageError] = useState('');
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ card: Card; startX: number; startY: number; step: number; resize: boolean } | null>(null);
  const selected = monitors.find(m => m.uuid === monitorId);
  const fields = selected?.check_items.json_fields || [];
  const historyIds = [...new Set(cards.filter(c => c.kind !== 'status').flatMap(card => [card, ...(card.extras || [])]).filter(source => monitors.some(m => m.uuid === source.monitorId)).map(source => source.monitorId))].sort().join(',');
  const numeric = kind === 'response' || (kind === 'json' && fields[Number(fieldIndex)]?.type === 'number');
  const gauge = numeric && display === 'gauge';
  const validRange = Number.isFinite(Number(gaugeMin)) && Number.isFinite(Number(gaugeMax)) && gaugeMin.trim() !== '' && gaugeMax.trim() !== '' && Number(gaugeMax) > Number(gaugeMin);
  const canGroup = !gauge && (kind === 'uptime' || kind === 'response' || (kind === 'json' && fields[Number(fieldIndex)]?.type === 'number'));
  const baseKey = sourceKey({ monitorId, field: kind === 'json' ? fields[Number(fieldIndex)] : undefined });
  const options: Source[] = canGroup ? monitors.flatMap(monitor => kind === 'json'
    ? (monitor.check_items.json_fields || []).filter(field => field.type === 'number').map(field => ({ monitorId: monitor.uuid, field }))
    : kind === 'response' && monitor.check_type !== 'pull' ? [] : [{ monitorId: monitor.uuid }]).filter(source => sourceKey(source) !== baseKey) : [];
  function sourceLabel(source: Source) {
    const monitor = monitors.find(monitor => monitor.uuid === source.monitorId);
    const field = source.field && (monitor?.check_items.json_fields?.find(field => JSON.stringify(field.path) === JSON.stringify(source.field?.path)) || source.field);
    return `${monitor?.name || '削除された監視'}${field ? ` / ${fieldLabel(field)}` : ''}`;
  }

  useEffect(() => {
    if (moving) return;
    try { localStorage.setItem(storageKey, JSON.stringify(cards)); setStorageError(''); }
    catch { setStorageError('配置を保存できませんでした。ブラウザーのストレージ設定を確認してください。'); }
  }, [cards, moving]);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const ids = historyIds ? historyIds.split(',') : [];
    setErrors({});
    async function load() {
      if (pending) return;
      pending = true; setLoading(true);
      await Promise.all(ids.map(async id => {
        try {
          const data = await api<CheckResult[]>(`/monitors/${id}/results?limit=100`, { signal: controller.signal });
          if (!controller.signal.aborted) { setHistory(current => ({ ...current, [id]: data })); setErrors(current => ({ ...current, [id]: '' })); }
        } catch (error) { if (!controller.signal.aborted) setErrors(current => ({ ...current, [id]: errorMessage(error) })); }
      }));
      pending = false; if (!controller.signal.aborted) setLoading(false);
    }
    void load();
    const timer = autoRefresh ? window.setInterval(() => { if (!document.hidden) void load(); }, 5000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [api, epoch, historyIds, autoRefresh]);

  function updateCard(card: Card) {
    setCards(current => fits(card, current) ? current.map(row => row.id === card.id ? card : row) : current);
  }
  function start(event: PointerEvent<HTMLButtonElement>, card: Card, resize = false) {
    if (event.button !== 0 || !board.current) return;
    event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current = { card, startX: event.clientX, startY: event.clientY, step: (board.current.getBoundingClientRect().width + 16) / 12, resize };
    setMoving(card.id);
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    const drag = gesture.current;
    if (!drag) return;
    const dx = Math.round((event.clientX - drag.startX) / drag.step);
    const dy = Math.round((event.clientY - drag.startY) / 96);
    const card = { ...drag.card };
    if (drag.resize) { card.w = Math.max(3, Math.min(12 - card.x, card.w + dx)); card.h = Math.max(1, Math.min(12, card.h + dy)); }
    else { card.x = Math.max(0, Math.min(12 - card.w, card.x + dx)); card.y = Math.max(0, Math.min(1000, card.y + dy)); }
    updateCard(card);
  }
  function end(cancel = false) {
    if (cancel && gesture.current) updateCard(gesture.current.card);
    gesture.current = null; setMoving(null);
  }
  function keyboard(event: KeyboardEvent, card: Card, resize = false) {
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const delta = directions[event.key]; if (!delta) return;
    event.preventDefault();
    if (resize) updateCard({ ...card, w: Math.max(3, Math.min(12 - card.x, card.w + delta[0])), h: Math.max(1, Math.min(12, card.h + delta[1])) });
    else updateCard({ ...card, x: Math.max(0, Math.min(12 - card.w, card.x + delta[0])), y: Math.max(0, Math.min(1000, card.y + delta[1])) });
  }
  function add() {
    if (!selected || (!editingCard && cards.length >= 60) || (kind === 'json' && !fields[Number(fieldIndex)])) return;
    if (gauge && !validRange) return;
    const presentation = { display: gauge ? 'gauge' as const : 'graph' as const, gaugeMin: Number(gaugeMin), gaugeMax: Number(gaugeMax) };
    const grouped = canGroup ? extras.filter(source => options.some(option => sourceKey(option) === sourceKey(source))) : [];
    if (editingCard) {
      setCards(current => current.map(card => card.id === editingCard ? { ...card, ...presentation, monitorId, kind, field: kind === 'json' ? fields[Number(fieldIndex)] : undefined, extras: grouped } : card));
      setAdding(false); return;
    }
    const card: Card = { ...presentation, extras: grouped, id: crypto.randomUUID(), monitorId, kind, ...(kind === 'json' ? { field: fields[Number(fieldIndex)] } : {}), x: 0, y: 0, w: 4, h: kind === 'uptime' ? Math.min(12, 2 + grouped.length) : 4 };
    for (let y = 0; y <= 1000; y++) {
      for (let x = 0; x <= 8; x++) {
        card.x = x; card.y = y;
        if (fits(card, cards)) { setCards([...cards, card]); setAdding(false); setEditing(true); return; }
      }
    }
  }
  function openAdd() { setDisplay('graph'); setGaugeMin('0'); setGaugeMax('100'); setMonitorId(monitors[0]?.uuid || ''); setKind('status'); setFieldIndex('0'); setExtras([]); setEditingCard(''); setAdding(true); }
  function editContent(card: Card) {
    setDisplay(card.display || 'graph'); setGaugeMin(String(card.gaugeMin ?? 0)); setGaugeMax(String(card.gaugeMax ?? 100));
    setMonitorId(card.monitorId); setKind(card.kind);
    const index = monitors.find(monitor => monitor.uuid === card.monitorId)?.check_items.json_fields?.findIndex(field => JSON.stringify(field.path) === JSON.stringify(card.field?.path)) ?? 0;
    setFieldIndex(String(Math.max(0, index))); setExtras(card.extras || []); setEditingCard(card.id); setAdding(true);
  }
  const rows = Math.max(5, ...cards.map(card => card.y + card.h + (editing ? 2 : 0)));
  return <>
    <Controls>
      <Button primary onClick={openAdd} disabled={!monitors.length || cards.length >= 60}><Plus />カードを追加</Button>
      <Button aria-pressed={editing} onClick={() => setEditing(value => !value)}><Settings2 />{editing ? '配置を完了' : '配置を編集'}</Button>
      <Button aria-pressed={autoRefresh} onClick={onAutoRefresh}>{autoRefresh ? '自動更新中' : '自動更新オフ'}</Button>

    </Controls>
    {storageError && <Notice bad role="alert">{storageError}</Notice>}
    {!cards.length ? <Panel><Empty><LayoutDashboard /><h3>カードなし</h3>{monitors.length ? <Button onClick={openAdd}><Plus />カードを追加する</Button> : <Button onClick={() => onManage()}>監視管理を開く</Button>}</Empty></Panel>
      : <Board ref={board} editing={editing} role="region" aria-label="カードダッシュボード" style={{ gridTemplateRows: `repeat(${rows}, 80px)` }}>
        {cards.map(card => {
          const monitor = monitors.find(m => m.uuid === card.monitorId);
          const field = card.kind === 'json' ? monitor?.check_items.json_fields?.find(field => JSON.stringify(field.path) === JSON.stringify(card.field?.path)) || card.field : undefined;
          const isGauge = card.display === 'gauge' && (card.kind === 'response' || (card.kind === 'json' && field?.type === 'number'));
          const grouped = !isGauge && (card.extras?.length || 0) > 0;
          const title = grouped ? `${card.kind === 'uptime' ? '稼働の記録' : card.kind === 'response' ? '応答時間' : '数値グラフ'}（${1 + card.extras!.length}系列）` : field?.title?.trim() || monitor?.name || (ready ? '削除された監視' : '監視を取得中…');
          const label = card.kind === 'status' ? '稼働状態' : card.kind === 'response' ? (isGauge ? '応答時間 · タコメータ' : '応答時間') : card.kind === 'uptime' ? '稼働の記録' : `${fieldLabel(field!)} · ${card.field!.type === 'number' ? (isGauge ? 'タコメータ' : '数値グラフ') : card.field!.type === 'string' ? '文字列' : '真偽値'}`;
          const data = history[card.monitorId] || [];
          return <Tile cardHeight={card.h} key={card.id} aria-label={`${title} / ${label}`} data-card-id={card.id} style={{ order: card.y * 12 + card.x, gridColumn: `${card.x + 1} / span ${card.w}`, gridRow: `${card.y + 1} / span ${card.h}`, outline: moving === card.id ? '2px solid #cb7746' : undefined }}>
            {editing && <div role="toolbar" aria-label={`${title} のカード操作`}>
              {editing && <Handle compact aria-label={`${title} のカードを移動`} title="ドラッグまたは矢印キーで移動" onPointerDown={event => start(event, card)} onPointerMove={move} onPointerUp={() => end()} onPointerCancel={() => end(true)} onLostPointerCapture={() => end()} onKeyDown={event => keyboard(event, card)}><Grip /></Handle>}
              {monitor && <IconButton compact aria-label="監視管理で開く" title="監視管理で開く" style={{ border: 0, background: 'transparent', color: color.muted, padding: 4, minWidth: 24, minHeight: 24 }} onClick={() => onManage(monitor.uuid)}><ArrowUpRight size={14} /></IconButton>}
              {editing && <IconButton compact aria-label={`${title} のカード内容を編集`} title="カード内容を編集" onClick={() => editContent(card)}><Settings2 /></IconButton>}
              {editing && <IconButton compact aria-label={`${title} のカードを削除`} onClick={() => setCards(current => current.filter(row => row.id !== card.id))}><X /></IconButton>}
            </div>}
            <div style={{ padding: card.h === 1 ? '0 8px' : 20, overflow: 'auto', flex: 1, minHeight: 0 }}>
              <h2 style={{ margin: card.h === 1 ? '4px 0' : '0 0 12px', fontSize: card.h === 1 ? 11 : 13, fontWeight: 600, overflowWrap: 'anywhere' }}>{grouped ? title : field ? `${monitor?.name || title} / ${fieldLabel(field)}` : `${title} / ${label}`}</h2>
              {!monitor && !grouped ? <Muted>{ready ? '監視なし' : '読み込み中…'}</Muted> : <>
                {grouped && card.kind !== 'status' ? <GroupedGraphs kind={card.kind} compact={card.h === 1} series={[{ monitorId: card.monitorId, field: card.field }, ...card.extras!].map(source => {
                  const sourceMonitor = monitors.find(monitor => monitor.uuid === source.monitorId);
                  const sourceField = source.field && (sourceMonitor?.check_items.json_fields?.find(field => JSON.stringify(field.path) === JSON.stringify(source.field?.path)) || source.field);
                  return { id: sourceKey(source), label: sourceLabel(source), results: history[source.monitorId] || [], field: sourceField, error: errors[source.monitorId], missing: ready && !sourceMonitor };
                })} /> : card.kind === 'status' ? <><Badge tone={tone(monitor!)}>{statusLabel(monitor!)}</Badge><p style={{ fontSize: 28, margin: '20px 0', fontWeight: 600 }}>{monitor?.state?.response_time ?? '—'} <Muted>ms</Muted></p><Muted>最終確認 {dateTime(monitor?.state?.last_checked_at)}</Muted></>
                  : <>{errors[card.monitorId] && <Notice bad role="alert">{errors[card.monitorId]}</Notice>}{loading && !history[card.monitorId] ? <Muted>履歴を取得中…</Muted> : isGauge ? <Tachometer label={card.kind === 'response' ? '応答時間' : fieldLabel(field!)} value={card.kind === 'response' ? data[0]?.response_time : data[0] ? jsonValues(data[0]).find(value => value.type === 'number' && JSON.stringify(value.path) === JSON.stringify(field?.path))?.value : null} min={card.gaugeMin ?? 0} max={card.gaugeMax ?? 100} unit={card.kind === 'response' ? 'ms' : ''} /> : card.kind === 'response' ? <ResponseChart results={data} /> : card.kind === 'uptime' ? <UptimeHistory results={data} compact={card.h === 1} /> : <JsonMetrics fields={[field!]} results={data} />}</>}

              </>}
            </div>
            {editing && <Resize aria-label={`${title} のカードサイズを変更`} title="ドラッグまたは矢印キーでサイズを変更" onPointerDown={event => start(event, card, true)} onPointerMove={move} onPointerUp={() => end()} onPointerCancel={() => end(true)} onLostPointerCapture={() => end()} onKeyDown={event => keyboard(event, card, true)}><ArrowDownRight /></Resize>}
          </Tile>;
        })}
      </Board>}
    {adding && <Dialog title={editingCard ? 'カード内容を編集' : 'ダッシュボードにカードを追加'} onClose={() => setAdding(false)}>
      <form onSubmit={event => { event.preventDefault(); add(); }}>
        <div style={{ padding: 24, display: 'grid', gap: 20 }}>
          <Field>表示する監視<Select aria-label="表示する監視" value={monitorId} onChange={event => { setMonitorId(event.target.value); setKind('status'); setFieldIndex('0'); setExtras([]); }}>{monitors.map(monitor => <option key={monitor.uuid} value={monitor.uuid}>{monitor.name}</option>)}</Select></Field>
          <Field>カードの内容<Select aria-label="カードの内容" value={kind} onChange={event => { setKind(event.target.value as Card['kind']); setExtras([]); }}><option value="status">稼働状態</option><option value="uptime">稼働の記録グラフ</option>{selected?.check_type === 'pull' && <option value="response">応答時間グラフ</option>}{!!fields.length && <option value="json">JSON の値・グラフ</option>}</Select></Field>
          {kind === 'json' && <Field>JSON の項目<Select aria-label="JSON の項目" value={fieldIndex} onChange={event => { setFieldIndex(event.target.value); setExtras([]); }}>{fields.map((field, index) => <option key={index} value={index}>{fieldLabel(field)} ({field.type})</option>)}</Select></Field>}
          {numeric && <>
            <Field>数値の表示<Select aria-label="数値の表示" value={display} onChange={event => setDisplay(event.target.value as 'graph' | 'gauge')}><option value="graph">グラフ</option><option value="gauge">タコメータ</option></Select></Field>
            {gauge && <><Field>メーターの最小値<Input aria-label="メーターの最小値" type="number" step="any" required value={gaugeMin} onChange={event => setGaugeMin(event.target.value)} /></Field><Field>メーターの最大値<Input aria-label="メーターの最大値" type="number" step="any" required value={gaugeMax} onChange={event => setGaugeMax(event.target.value)} /></Field>{!validRange && <Notice bad>最大値は最小値より大きい数値を指定してください。</Notice>}</>}
          </>}
          {canGroup && !!options.length && <fieldset style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <legend style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>一緒に表示するグラフ</legend>
            <div style={{ display: 'grid', gap: 12, maxHeight: 240, overflow: 'auto' }}>{options.map(source => {
              const checked = extras.some(extra => sourceKey(extra) === sourceKey(source));
              return <label key={sourceKey(source)} style={{ fontSize: 12, overflowWrap: 'anywhere' }}><input type="checkbox" checked={checked} disabled={!checked && extras.length >= 15} onChange={event => setExtras(current => event.target.checked ? [...current, source] : current.filter(extra => sourceKey(extra) !== sourceKey(source)))} /> {sourceLabel(source)}</label>;
            })}</div>
          </fieldset>}
        </div>
        <div style={{ padding: '18px 24px', borderTop: `1px solid ${color.line}`, display: 'flex', justifyContent: 'end', gap: 8 }}><Button type="button" onClick={() => setAdding(false)}>キャンセル</Button><Button primary type="submit" disabled={!selected || (gauge && !validRange)}>{editingCard ? '変更を保存' : '追加する'}</Button></div>
      </form>
    </Dialog>}
  </>;
}
