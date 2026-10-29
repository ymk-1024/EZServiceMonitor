import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Global, css } from '@emotion/react';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Global styles={css`
      * { box-sizing: border-box; }
      body { margin: 0; color: #243332; background: #f7f8f5; font-family: 'Segoe UI', 'Yu Gothic UI', 'Hiragino Kaku Gothic ProN', Meiryo, sans-serif; -webkit-font-smoothing: antialiased; font-size: 13px; }
      button, input, select, textarea { font-family: inherit; }
      button, a, input, select, summary { -webkit-tap-highlight-color: transparent; }
      button:focus-visible, a:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid #cc7a43; outline-offset: 3px; }
      button { color: inherit; } a { color: #b76232; } button { touch-action: manipulation; }
      ::selection { background: #f3d6bf; } h1, h2, h3, p { overflow-wrap: anywhere; }
      ::-webkit-scrollbar { width: 7px; height: 7px; } ::-webkit-scrollbar-thumb { background: #d1d9d0; border-radius: 8px; }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
    `} />
    <App />
  </StrictMode>,
);
