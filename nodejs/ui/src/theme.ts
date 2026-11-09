import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
const storageKey = 'ez-monitor-theme';
function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'light' || value === 'dark' ? value : null;
  } catch { return null; }
}
function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyTheme(theme: Theme) { document.documentElement.dataset.theme = theme; }
export function initializeTheme() { applyTheme(savedTheme() ?? systemTheme()); }
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => savedTheme() ?? systemTheme());
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      const next = savedTheme() ?? systemTheme();
      applyTheme(next);
      setTheme(next);
    };
    media.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(storageKey, next); } catch { /* Switching also works without storage. */ }
    applyTheme(next);
    setTheme(next);
  }
  return [theme, toggleTheme] as const;
}
