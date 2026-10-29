import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import styled from '@emotion/styled';
import { AlertTriangle, Check, Copy, X } from 'lucide-react';
import { Button, Field, Grid, IconButton, Input, Notice, Select, TextArea, color } from '../styles';
import JsonFields from './JsonFields';
import type { JsonField, Monitor, MonitorInput } from '../types';
import { errorMessage } from '../api';

const Shell = styled.dialog`
  border: 1px solid #e4e8e0; border-radius: 13px; padding: 0; width: min(590px, calc(100vw - 32px));
  max-height: calc(100dvh - 48px); color: ${color.ink}; box-shadow: 0 24px 100px #13251f33;
  &::backdrop { background: #15271d66; backdrop-filter: blur(3px); }
`;
const Head = styled.div`
  display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 22px 24px; border-bottom: 1px solid ${color.line};
  h2 { font-size: 18px; letter-spacing: -.4px; margin: 0; } p { font-size: 11px; color: ${color.muted}; margin: 6px 0 0; }
`;
const Body = styled.div`padding: 24px; display: flex; flex-direction: column; gap: 20px;`;
const Footer = styled.div`display: flex; justify-content: flex-end; gap: 9px; border-top: 1px solid ${color.line}; padding: 18px 24px;`;
const TypeButton = styled.button<{ active: boolean }>`
  display: flex; flex-direction: column; text-align: left; gap: 6px; padding: 14px; border-radius: 7px; font-size: 13px;
  border: 1px solid ${p => p.active ? '#cd885b' : '#e2e7e0'}; background: ${p => p.active ? '#fcf7f0' : 'white'}; cursor: pointer;
  span { font-size: 11px; color: ${color.muted}; line-height: 1.6; } &:disabled { cursor: default; }
`;

export function Dialog({ title, children, onClose, busy = false }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <Shell ref={ref} aria-label={title} onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <Head><div><h2>{title}</h2></div><IconButton type="button" aria-label="閉じる" disabled={busy} onClick={onClose}><X /></IconButton></Head>
    {children}
  </Shell>;
}

export function MonitorForm({ monitor, onClose, onSave, onPreview }: {
  monitor?: Monitor; onClose: () => void; onSave: (input: MonitorInput) => Promise<void>; onPreview: (input: MonitorInput) => Promise<{ json: unknown }>;
}) {
  const [kind, setKind] = useState<'pull' | 'push'>(monitor?.check_type || 'pull');
  const [name, setName] = useState(monitor?.name || '');
  const [url, setUrl] = useState(monitor?.url || '');
  const [interval, setInterval] = useState(monitor?.interval || 60);
  const [timeout, setTimeoutValue] = useState(monitor?.timeout_ms || 5000);
  const [latencyWarning, setLatencyWarning] = useState(monitor?.response_time_warning_ms ?? 0);
  const [warnings, setWarnings] = useState(monitor?.warning_threshold ?? 1);
  const [failures, setFailures] = useState(monitor?.failure_threshold || 3);
  const [returnWarnings, setReturnWarnings] = useState(monitor?.warning_return_threshold ?? 1);
  const [warningHold, setWarningHold] = useState(monitor?.warning_hold_count ?? 0);
  const [relapses, setRelapses] = useState(monitor?.relapse_threshold ?? 1);
  const [recoveries, setRecoveries] = useState(monitor?.recovery_threshold || 2);
  const [retention, setRetention] = useState(monitor?.retention_days ?? 30);
  const [method, setMethod] = useState(monitor?.request_method || 'GET');
  const [headers, setHeaders] = useState(JSON.stringify(monitor?.request_headers || {}, null, 2));
  const [body, setBody] = useState(monitor?.request_body || '');
  const [expected, setExpected] = useState(String(monitor?.check_items.expected_status ?? ''));
  const [includes, setIncludes] = useState(monitor?.check_items.body_includes || '');
  const [jsonFields, setJsonFields] = useState<JsonField[]>(monitor?.check_items.json_fields || []);
  const [enabled, setEnabled] = useState(monitor?.enabled ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function input(): MonitorInput {
      if (warnings > failures) throw new Error('警告しきい値は障害しきい値以下で指定してください。');
      let parsedHeaders: Record<string, string>;
      try {
        parsedHeaders = JSON.parse(headers);
        if (!parsedHeaders || Array.isArray(parsedHeaders) || typeof parsedHeaders !== 'object' || Object.values(parsedHeaders).some(value => typeof value !== 'string')) throw new Error();
      } catch { throw new Error('リクエストヘッダーは、値が文字列の JSON オブジェクトで入力してください。'); }
      return { name: name.trim(), check_type: kind, url: kind === 'pull' ? url : null, interval,
        enabled, timeout_ms: timeout, response_time_warning_ms: kind === 'pull' ? latencyWarning : 0, warning_threshold: warnings, failure_threshold: failures, recovery_threshold: recoveries, warning_return_threshold: returnWarnings, warning_hold_count: warningHold, relapse_threshold: relapses, retention_days: retention,
        request_method: method, request_headers: parsedHeaders, request_body: ['GET', 'HEAD'].includes(method) || !body ? null : body,
        check_items: { ...(expected !== '' ? { expected_status: Number(expected) } : {}), ...(includes ? { body_includes: includes } : {}), ...(jsonFields.length ? { json_fields: jsonFields } : {}) } };
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      await onSave(input());
    } catch (error) { setError(errorMessage(error)); } finally { setBusy(false); }
  }
  return <Dialog title={monitor ? '監視を編集' : '新しい監視を追加'} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <fieldset disabled={busy} style={{ padding: 0, margin: 0, border: 0, minWidth: 0 }}>
        <Body>
          {error && <Notice bad role="alert"><AlertTriangle />{error}</Notice>}
          <Grid aria-label="監視方法">
            <TypeButton type="button" active={kind === 'pull'} aria-pressed={kind === 'pull'} disabled={!!monitor} onClick={() => setKind('pull')}><strong>↓ Pull 監視</strong></TypeButton>
            <TypeButton type="button" active={kind === 'push'} aria-pressed={kind === 'push'} disabled={!!monitor} onClick={() => setKind('push')}><strong>↑ Push 監視</strong></TypeButton>
          </Grid>
          <Field>監視名<Input autoFocus required maxLength={200} value={name} onChange={e => setName(e.target.value)} placeholder="例：本番 API サーバー" /></Field>
          {kind === 'pull' ? <Field>監視先 URL<Input required type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/health" /></Field> : null}
          <Grid>
            <Field>{kind === 'pull' ? '実行間隔（秒）' : '受信期限（秒）'}<Input required type="number" min={1} max={86400} value={interval} onChange={e => setInterval(Number(e.target.value))} /></Field>
            <Field>保存期間（日）<Input required type="number" min={0} max={36500} value={retention} onChange={e => setRetention(Number(e.target.value))} /></Field>
          </Grid>
          {kind === 'pull' && <Field>応答時間の警告しきい値（ms・0：無効）<Input required type="number" min={0} max={300000} value={latencyWarning} onChange={e => setLatencyWarning(Number(e.target.value))} /></Field>}
          <Field>警告と判定する連続失敗回数（0：無効）<Input required type="number" min={0} max={100} value={warnings} onChange={e => setWarnings(Number(e.target.value))} /></Field>
          <Grid>
            <Field>障害と判定する連続失敗回数<Input required type="number" min={1} max={100} value={failures} onChange={e => setFailures(Number(e.target.value))} /></Field>
            <Field>復旧と判定する連続成功回数<Input required type="number" min={1} max={100} value={recoveries} onChange={e => setRecoveries(Number(e.target.value))} /></Field>
          </Grid>
          <Grid>
            <Field>障害から警告に戻す連続成功回数<Input required type="number" min={1} max={100} value={returnWarnings} onChange={e => setReturnWarnings(Number(e.target.value))} /></Field>
            <Field>警告を経由する最小判定回数<Input required type="number" min={0} max={100} value={warningHold} onChange={e => setWarningHold(Number(e.target.value))} /></Field>
            <Field>復旧確認中に障害に戻す連続失敗回数<Input required type="number" min={1} max={100} value={relapses} onChange={e => setRelapses(Number(e.target.value))} /></Field>
          </Grid>
          {kind === 'pull' && <details><summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>リクエスト・判定条件の詳細</summary><div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 18 }}>
            <Grid>
              <Field>HTTP メソッド<Select value={method} onChange={e => setMethod(e.target.value)}>{['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].map(value => <option key={value}>{value}</option>)}</Select></Field>
              <Field>タイムアウト（ミリ秒）<Input required type="number" min={1} max={300000} value={timeout} onChange={e => setTimeoutValue(Number(e.target.value))} /></Field>
            </Grid>
            <Field>期待する HTTP ステータス<Input type="number" min={100} max={599} value={expected} onChange={e => setExpected(e.target.value)} placeholder="未指定：200 ～ 299" /></Field>
            <Field>応答本文に含む文字列<Input value={includes} maxLength={65536} onChange={e => setIncludes(e.target.value)} placeholder="未指定：本文を確認しない" /></Field>
            <Field>リクエストヘッダー（JSON）<TextArea value={headers} onChange={e => setHeaders(e.target.value)} spellCheck={false} /></Field>
            {!['GET', 'HEAD'].includes(method) && <Field>リクエスト本文<TextArea value={body} onChange={e => setBody(e.target.value)} spellCheck={false} /></Field>}
          </div></details>}
          {<JsonFields push={kind === 'push'} fields={jsonFields} onChange={setJsonFields} onPreview={() => onPreview({ ...input(), name: name.trim() || 'JSON preview' })} />}
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />保存後に監視を有効にする</label>
        </Body>
      </fieldset>
      <Footer><Button type="button" onClick={onClose} disabled={busy}>キャンセル</Button><Button primary type="submit" disabled={busy}>{busy ? '保存中…' : monitor ? '変更を保存' : '監視を追加'}</Button></Footer>
    </form>
  </Dialog>;
}

export function ConnectionDialog({ currentKey, onSave, onClose }: { currentKey: string; onSave: (key: string) => void; onClose: () => void }) {
  const [key, setKey] = useState(currentKey);
  return <Dialog title="接続設定" onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); onSave(key.trim()); }}><Body>
      <Field>管理 API キー<Input autoFocus type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} placeholder="API キーを入力" /></Field>
    </Body><Footer><Button type="button" onClick={onClose}>キャンセル</Button><Button type="submit" primary>接続する</Button></Footer></form>
  </Dialog>;
}

export function ConfirmDialog({ title, text, label, danger, busy, error, onClose, onConfirm }: {
  title: string; text: string; label: string; danger?: boolean; busy: boolean; error: string; onClose: () => void; onConfirm: () => void;
}) {
  return <Dialog title={title} onClose={onClose} busy={busy}>
    <Body><p style={{ lineHeight: 1.9, margin: 0 }}>{text}</p>{error && <Notice bad role="alert">{error}</Notice>}</Body>
    <Footer><Button onClick={onClose} disabled={busy}>キャンセル</Button><Button danger={danger} primary={!danger} onClick={onConfirm} disabled={busy}>{busy ? '処理中…' : label}</Button></Footer>
  </Dialog>;
}

export function PushUrlDialog({ url, onClose }: { url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); } catch { setError('自動コピーできませんでした。URL を選択して手動でコピーしてください。'); }
  }
  return <Dialog title="Push URL を発行しました" onClose={onClose}>
    <Body>
      <Field>専用 URL<Input readOnly autoFocus value={url} onFocus={e => e.target.select()} style={{ fontFamily: 'Consolas, monospace', fontSize: 11 }} /></Field>
      <Button onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? 'コピーしました' : 'URL をコピー'}</Button>
      {error && <Notice bad role="alert">{error}</Notice>}
    </Body><Footer><Button primary onClick={onClose}>控えたので閉じる</Button></Footer>
  </Dialog>;
}
