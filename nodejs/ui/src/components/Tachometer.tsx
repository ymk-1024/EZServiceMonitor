import styled from '@emotion/styled';
import { Muted } from '../styles';

const Needle = styled.line`
  transform-box: view-box;
  transform-origin: 150px 135px;
  transition: transform 800ms cubic-bezier(0.22, 1, 0.36, 1);
  @media (prefers-reduced-motion: reduce) { transition: none; }
`;

export default function Tachometer({ label, value, min, max, unit = '' }: {
  label: string; value: unknown; min: number; max: number; unit?: string;
}) {
  const available = typeof value === 'number' && Number.isFinite(value);
  const validRange = Number.isFinite(min) && Number.isFinite(max) && max > min;
  if (!validRange) return <Muted>メーターの範囲を設定してください。</Muted>;
  const ratio = available ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
  const point = (fraction: number, radius: number) => {
    const angle = (150 + fraction * 240) * Math.PI / 180;
    return { x: 150 + Math.cos(angle) * radius, y: 135 + Math.sin(angle) * radius };
  };
  const start = point(0, 100), end = point(1, 100);
  const formatted = available ? value.toLocaleString('ja-JP', { maximumFractionDigits: 3 }) : '未取得';
  return <div style={{ maxWidth: 420, margin: '0 auto' }}>
    <svg viewBox="0 0 300 230" width="100%" role="img" aria-label={`${label} のタコメータ: ${formatted}${unit ? ` ${unit}` : ''}（最小 ${min} / 最大 ${max}）`}>
      <path d={`M ${start.x} ${start.y} A 100 100 0 1 1 ${end.x} ${end.y}`} fill="none" stroke="var(--shade-6)" strokeWidth="12" strokeLinecap="round" />
      {Array.from({ length: 21 }, (_, index) => {
        const fraction = index / 20, major = index % 4 === 0;
        const outer = point(fraction, 88), inner = point(fraction, major ? 75 : 81), text = point(fraction, 61);
        return <g key={index}>
          <line x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} stroke="var(--muted)" strokeWidth={major ? 2 : 1} />
          {major && <text x={text.x} y={text.y} textAnchor="middle" dominantBaseline="middle" fontSize="10" fill="var(--muted)">{(min + fraction * (max - min)).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}</text>}
        </g>;
      })}
      {available && <><Needle style={{ transform: `rotate(${150 + ratio * 240}deg)` }} x1="150" y1="135" x2="226" y2="135" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" /><circle cx="150" cy="135" r="6" fill="var(--ink)" /></>}
      <text x="150" y="191" textAnchor="middle" fontSize="26" fontWeight="600" fill="var(--ink)">{formatted}</text>
      <text x="150" y="214" textAnchor="middle" fontSize="12" fill="var(--muted)">{unit}</text>
    </svg>
    {available && (value < min || value > max) && <Muted>設定範囲外（{min} ～ {max}）</Muted>}
  </div>;
}
