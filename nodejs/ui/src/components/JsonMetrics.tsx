import type { CheckResult, JsonField, JsonValue } from '../types';
import { Muted, Mono } from '../styles';
import { fieldLabel } from './JsonFields';

export function jsonValues(result: CheckResult): JsonValue[] {
  try { const values = JSON.parse(result.response_body || '[]'); return Array.isArray(values) ? values : []; } catch { return []; }
}
export function JsonText({ value }: { value: string }) {
  return <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value === '' ? '（空文字列）' : value}</span>;
}
export default function JsonMetrics({ fields, results }: { fields: JsonField[]; results: CheckResult[] }) {
  return <div style={{ display: 'grid', gap: 20 }}>{fields.map(field => {
    const values = results.slice(0, 100).reverse().map(result => ({ at: result.created_at, value: jsonValues(result).find(value => JSON.stringify(value.path) === JSON.stringify(field.path) && value.type === field.type)?.value ?? null }));
    const numbers = values.flatMap(row => typeof row.value === 'number' && Number.isFinite(row.value) ? [row.value] : []);
    const min = Math.min(...numbers), max = Math.max(...numbers);
    const range = max - min || Math.max(Math.abs(max) * .1, 1);
    const y = (value: number) => 88 - (value - min) / range * 62;
    const x = (index: number) => 12 + index / Math.max(values.length - 1, 1) * 276;
    let previous = false;
    const path = values.map((row, index) => {
      if (typeof row.value !== 'number') { previous = false; return ''; }
      const command = previous ? 'L' : 'M'; previous = true;
      return `${command}${x(index)},${y(row.value)}`;
    }).join(' ');
    const latest = values.at(-1)?.value;
    return <div key={JSON.stringify(field.path)} style={{ overflowWrap: 'anywhere' }}>
      {(field.type !== 'string' || field.title?.trim()) && <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}><strong>{fieldLabel(field)}</strong>{field.type !== 'string' && <Mono>{latest === null || latest === undefined ? '未取得' : String(latest)}</Mono>}</div>}
      {field.type === 'string' && <div aria-label={`${fieldLabel(field)} の文字列`} style={{ padding: 12, background: 'var(--shade-2)', borderRadius: 6, fontSize: 12, lineHeight: 1.8 }}>{typeof latest === 'string' ? <JsonText value={latest} /> : <Muted>未取得</Muted>}</div>}
      {field.type === 'number' && (numbers.length ? <>
        <svg viewBox="0 0 300 112" width="100%" height="122" role="img" aria-label={`${fieldLabel(field)} の数値グラフ`}>
          {[26, 57, 88].map(v => <line key={v} x1="12" y1={v} x2="288" y2={v} stroke="var(--shade-31)" />)}
          <path d={path} fill="none" stroke="var(--shade-33)" strokeWidth="2" />
          {values.map((row, index) => typeof row.value === 'number' && <circle key={index} cx={x(index)} cy={y(row.value)} r="2.5" fill="var(--shade-33)"><title>{new Date(row.at).toLocaleString('ja-JP')}: {row.value}</title></circle>)}
          <text x="12" y="108" fontSize="9" fill="var(--shade-32)">{values[0] && new Date(values[0].at).toLocaleTimeString('ja-JP')}</text><text x="288" y="108" textAnchor="end" fontSize="9" fill="var(--shade-32)">{values.at(-1) && new Date(values.at(-1)!.at).toLocaleTimeString('ja-JP')}</text>
        </svg><Muted>最小 {min} / 最大 {max} · 直近 {values.length} 回</Muted>
      </> : <p><Muted>データなし</Muted></p>)}
    </div>;
  })}</div>;
}
