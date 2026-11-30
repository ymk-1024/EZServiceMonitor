import './theme.css';
import { initializeTheme } from './theme';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Global, css } from '@emotion/react';
import WebLogin from './components/WebLogin';

initializeTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Global styles={css`
      * { box-sizing: border-box; }
      body { margin: 0; color: var(--ink); background: var(--canvas); font-family: 'Segoe UI', 'Yu Gothic UI', 'Hiragino Kaku Gothic ProN', Meiryo, sans-serif; -webkit-font-smoothing: antialiased; font-size: 13px; }
      button, input, select, textarea { font-family: inherit; }
      button, a, input, select, summary { -webkit-tap-highlight-color: transparent; }
      button:focus-visible, a:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #cc7a43; outline-offset: 3px; }
      button { color: inherit; } a { color: var(--shade-35); } button { touch-action: manipulation; }
      ::selection { background: var(--shade-36); } h1, h2, h3, p { overflow-wrap: anywhere; }
      ::-webkit-scrollbar { width: 7px; height: 7px; } ::-webkit-scrollbar-thumb { background: var(--shade-37); border-radius: 8px; }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
    `} />
    <WebLogin />
  </StrictMode>,
);
