import { useState } from 'react';
import styled from '@emotion/styled';
import { Moon, Sun } from 'lucide-react';
import type { createApi } from '../api';
import { Button, Field, Input, Notice, Panel, PanelHead } from '../styles';
import DiscordSettings from './DiscordSettings';
import IntegrationSettings from './IntegrationSettings';
import PublicUrlSettings from './PublicUrlSettings';

const Sections = styled.div`display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; max-width: 900px;`;
const Body = styled.div`padding: 24px; display: flex; flex-direction: column; gap: 18px; @media(max-width: 480px) { padding: 18px; }`;

export default function Settings({ api, currentKey, onSaveKey, theme, onToggleTheme, autoRefresh, onAutoRefresh }: {
  api: ReturnType<typeof createApi>; currentKey: string; onSaveKey: (key: string) => void;
  theme: 'light' | 'dark'; onToggleTheme: () => void; autoRefresh: boolean; onAutoRefresh: () => void;
}) {
  const [key, setKey] = useState(currentKey);
  const [saved, setSaved] = useState(false);
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  return <Sections>
    <Panel aria-label="接続設定" id="connection-settings">
      <PanelHead><div><h2>接続設定</h2><p>監視管理・Discord Bot 設定に使用する接続情報です。</p></div></PanelHead>
      <form onSubmit={event => { event.preventDefault(); onSaveKey(key.trim()); setSaved(true); }}>
        <Body>
          <Field>管理 API キー<Input aria-label="管理 API キー" type="password" autoComplete="off" value={key} onChange={event => { setKey(event.target.value); setSaved(false); }} placeholder="API キーを入力" />
            <small>管理キー未設定のサーバーには、空欄でローカル接続できます。</small>
          </Field>
          <div><Button primary type="submit">接続する</Button></div>
          {saved && <Notice role="status">接続設定を適用しました。</Notice>}
        </Body>
      </form>
    </Panel>
    <PublicUrlSettings api={api} onChange={setPublicBaseUrl} />
    <Panel aria-label="表示設定">
      <PanelHead><div><h2>表示設定</h2><p>画面のテーマと監視データの自動更新を設定します。</p></div></PanelHead>
      <Body>
        <Field as="div">表示テーマ<div><Button onClick={onToggleTheme} aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}</Button></div><small>現在: {theme === 'dark' ? 'ダークモード' : 'ライトモード'}。選択したテーマはこのブラウザーに保存されます。</small></Field>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}><input type="checkbox" checked={autoRefresh} onChange={onAutoRefresh} />監視データを自動更新する</label>
      </Body>
    </Panel>
    <DiscordSettings api={api} onConnection={() => { document.getElementById('connection-settings')?.scrollIntoView({ block: 'start' }); document.querySelector<HTMLInputElement>('#connection-settings input')?.focus(); }} />
    <IntegrationSettings api={api} publicBaseUrl={publicBaseUrl} />
  </Sections>;
}
