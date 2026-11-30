import { useState } from 'react';
import styled from '@emotion/styled';
import { LogOut, Moon, Sun } from 'lucide-react';
import { errorMessage } from '../api';
import type { createApi } from '../api';
import { Button, Field, Notice, Panel, PanelHead } from '../styles';
import DiscordSettings from './DiscordSettings';
import IntegrationSettings from './IntegrationSettings';
import PublicUrlSettings from './PublicUrlSettings';

const Sections = styled.div`display: grid; grid-template-columns: minmax(0, 1fr); gap: 22px; max-width: 900px;`;
const Body = styled.div`padding: 24px; display: flex; flex-direction: column; gap: 18px; @media(max-width: 480px) { padding: 18px; }`;

export default function Settings({ api, onLogout, theme, onToggleTheme, autoRefresh, onAutoRefresh }: {
  api: ReturnType<typeof createApi>; onLogout: () => Promise<void>;
  theme: 'light' | 'dark'; onToggleTheme: () => void; autoRefresh: boolean; onAutoRefresh: () => void;
}) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');

  async function logout() {
    setLoggingOut(true);
    setLogoutError('');
    try { await onLogout(); }
    catch (error) { setLogoutError(errorMessage(error)); setLoggingOut(false); }
  }
  const [publicBaseUrl, setPublicBaseUrl] = useState('');
  return <Sections>
    <Panel aria-label="ログイン状態">
      <PanelHead><h2>ログイン状態</h2></PanelHead>
      <Body>
        <div><Button type="button" onClick={() => void logout()} disabled={loggingOut}><LogOut />ログアウト</Button></div>
        {logoutError && <Notice bad role="alert">{logoutError}</Notice>}
      </Body>
    </Panel>
    <PublicUrlSettings api={api} onChange={setPublicBaseUrl} />
    <Panel aria-label="表示設定">
      <PanelHead><div><h2>表示設定</h2><p>画面のテーマと監視データの自動更新を設定します。</p></div></PanelHead>
      <Body>
        <Field as="div">表示テーマ<div><Button onClick={onToggleTheme} aria-label={theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}>{theme === 'dark' ? <Sun /> : <Moon />}{theme === 'dark' ? 'ライトモードに切り替え' : 'ダークモードに切り替え'}</Button></div><small>現在: {theme === 'dark' ? 'ダークモード' : 'ライトモード'}。選択したテーマはこのブラウザーに保存されます。</small></Field>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}><input type="checkbox" checked={autoRefresh} onChange={onAutoRefresh} />監視データを自動更新する</label>
      </Body>
    </Panel>
    <DiscordSettings api={api} />
    <IntegrationSettings api={api} publicBaseUrl={publicBaseUrl} />
  </Sections>;
}
