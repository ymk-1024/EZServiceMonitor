import type { CheckResult, JsonField } from '../types';
import { Muted, Notice } from '../styles';
import { jsonValues } from './JsonMetrics';
import { UptimeHistory } from './MonitorDetail';

export interface GraphSeries { id: string; label: string; results: CheckResult[]; field?: JsonField; error?: string; missing?: boolean }
const palette = ['#538b6c', '#c17a45', '#5b83b4', '#a66b9d', '#aa9841', '#539d9d', '#ba6165', '#7a76ac'];

export default function GroupedGraphs({ kind, series, compact }: { kind: 'response' | 'json' | 'uptime'; series: GraphSeries[]; compact: boolean }) {
  const values = series.map(row => row.results.slice(0, kind === 'response' ? 40 : 100).reverse().map(result => {
    const value = kind === 'response' ? result.response_time : jsonValues(result).find(value => JSON.stringify(value.path) === JSON.stringify(row.field?.path) && value.type === 'number')?.value;
    return { at: Date.parse(result.created_at), value: typeof value === 'number' && Number.isFinite(value) ? value : null };
  }));
  const numbers = values.flatMap(rows => rows.flatMap(row => row.value === null ? [] : [row.value]));
  const times = values.flatMap(rows => rows.map(row => row.at)).filter(Number.isFinite);
  const min = numbers.length ? Math.min(...numbers) : 0, max = numbers.length ? Math.max(...numbers) : 1;
  const first = times.length ? Math.min(...times) : 0, last = times.length ? Math.max(...times) : 1;
  const x = (at: number) => 48 + (at - first) / (last - first || 1) * 436;
  const y = (value: number) => 148 - (value - min) / (max - min || Math.max(Math.abs(max) * .1, 1)) * 124;
  return <div style={{ display: 'grid', gap: 12 }}>
    {kind === 'uptime' ? series.map(row => <div key={row.id}>
      <div style={{ fontSize: 11, overflowWrap: 'anywhere' }}>{row.label}</div>
      {row.error ? <Notice bad role="alert">{row.error}</Notice> : row.missing ? <Muted>監視なし</Muted> : <UptimeHistory results={row.results} compact={compact} />}
    </div>) : <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
        {series.map((row, index) => <div key={row.id} style={{ fontSize: 11, overflowWrap: 'anywhere' }}>
          <span style={{ color: palette[index % palette.length] }}>● </span>{row.label} <strong>{values[index].at(-1)?.value ?? '—'}{kind === 'response' ? ' ms' : ''}</strong>
          {row.error && <Notice bad role="alert">{row.error}</Notice>}{row.missing && <Muted> 監視なし</Muted>}
        </div>)}
      </div>
      {numbers.length ? <svg viewBox="0 0 500 180" width="100%" height="180" role="img" aria-label={`${series.length}系列の${kind === 'response' ? '応答時間' : '数値'}グラフ`}>
        {[24, 86, 148].map((position, index) => <g key={position}><line x1="48" y1={position} x2="484" y2={position} stroke="var(--shade-31)" /><text x="42" y={position + 3} textAnchor="end" fontSize="9" fill="var(--muted)">{(max - (max - min) * index / 2).toLocaleString('ja-JP', { maximumFractionDigits: 2 })}</text></g>)}
        {series.map((row, index) => {
          let previous = false;
          const path = values[index].map(point => {
            if (point.value === null || !Number.isFinite(point.at)) { previous = false; return ''; }
            const command = previous ? 'L' : 'M'; previous = true;
            return `${command}${x(point.at)},${y(point.value)}`;
          }).join(' ');
          return <g key={row.id} aria-label={row.label}>
            <path d={path} fill="none" stroke={palette[index % palette.length]} strokeWidth="2" />
            {values[index].map((point, i) => point.value !== null && Number.isFinite(point.at) && <circle key={i} cx={x(point.at)} cy={y(point.value)} r="2.5" fill={palette[index % palette.length]}><title>{row.label} · {new Date(point.at).toLocaleString('ja-JP')}: {point.value}</title></circle>)}
          </g>;
        })}
        <text x="48" y="173" fontSize="9" fill="var(--muted)">{new Date(first).toLocaleTimeString('ja-JP')}</text><text x="484" y="173" textAnchor="end" fontSize="9" fill="var(--muted)">{new Date(last).toLocaleTimeString('ja-JP')}</text>
      </svg> : <Muted>データなし</Muted>}
    </>}
  </div>;
}
