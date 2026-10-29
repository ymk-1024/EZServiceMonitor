import { useState } from 'react';
import type { JsonField } from '../types';
import { Button, Field, Select, Input, TextArea, Notice, Muted } from '../styles';
import { errorMessage } from '../api';

export const pathLabel = (path: string[]) => '$' + path.map(key => `[${JSON.stringify(key)}]`).join('');
export const fieldLabel = (field: JsonField) => field.title?.trim() || pathLabel(field.path);
export default function JsonFields({ fields, onChange, onPreview, push = false }: { push?: boolean; fields: JsonField[]; onChange: (fields: JsonField[]) => void; onPreview: () => Promise<{ json: unknown }> }) {
  const [sampleText, setSampleText] = useState('');
  const [sample, setSample] = useState<{ json: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const leaves: { path: string[]; value: unknown }[] = [];
  function walk(value: unknown, path: string[] = []) {
    if (leaves.length >= 500 || path.length > 32) return;
    if (value !== null && typeof value === 'object') Object.entries(value).forEach(([key, child]) => walk(child, [...path, key]));
    else leaves.push({ path, value });
  }
  if (sample) walk(sample.json);
  async function preview() {
    setBusy(true); setError('');
    try {
      if (push) {
        if (new TextEncoder().encode(sampleText).length > 65536) throw new Error('JSON は64 KiB以内で入力してください。');
        const json = JSON.parse(sampleText);
        if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('JSON オブジェクトを入力してください。');
        setSample({ json });
      } else setSample(await onPreview());
    } catch (error) { setError(errorMessage(error)); } finally { setBusy(false); }
  }
  return <section style={{ display: 'grid', gap: 12 }}>
    <strong style={{ fontSize: 12 }}>{push ? 'POST パラメータ' : 'レスポンス JSON の値を記録'}</strong>
    {push && <Field>送信 JSON サンプル<TextArea value={sampleText} onChange={event => setSampleText(event.target.value)} spellCheck={false} /></Field>}
    <Button type="button" disabled={busy} onClick={() => void preview()}>{busy ? '取得中…' : push ? 'JSON から項目を選択' : 'JSON を取得して項目を選択'}</Button>
    {error && <Notice bad role="alert">{error}</Notice>}
    {!!leaves.length && <div style={{ maxHeight: 260, overflow: 'auto', display: 'grid', gap: 10 }}>
      {leaves.map(({ path, value }) => {
        const selected = fields.some(field => JSON.stringify(field.path) === JSON.stringify(path));
        return <label key={JSON.stringify(path)} style={{ fontSize: 11, overflowWrap: 'anywhere' }}>
          <input type="checkbox" checked={selected} disabled={!selected && fields.length >= 30} onChange={event => onChange(event.target.checked ? [...fields, { path, type: typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string' }] : fields.filter(field => JSON.stringify(field.path) !== JSON.stringify(path)))} /> {pathLabel(path)} = {JSON.stringify(value)}
        </label>;
      })}
    </div>}
    {sample && !leaves.length && <Muted>選択できる値がありません。</Muted>}
    {fields.map((field, index) => <div key={JSON.stringify(field.path)} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
      <Field style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{pathLabel(field.path)}<Select aria-label={`${pathLabel(field.path)} の型`} value={field.type} onChange={event => onChange(fields.map((row, i) => i === index ? { ...row, type: event.target.value as JsonField['type'] } : row))}><option value="number">数値（グラフ）</option><option value="string">文字列</option><option value="boolean">真偽値</option></Select></Field>
      <Field style={{ flex: 1, minWidth: 120 }}>タイトル<Input aria-label={`${pathLabel(field.path)} のタイトル`} maxLength={200} value={field.title || ''} onChange={event => onChange(fields.map((row, i) => i === index ? { ...row, title: event.target.value } : row))} /></Field>
      <Button type="button" compact onClick={() => onChange(fields.filter((_, i) => i !== index))}>解除</Button>
    </div>)}
  </section>;
}
