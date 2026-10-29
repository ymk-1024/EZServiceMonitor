import { useSyncExternalStore } from 'react';
import type { Dispatch, SetStateAction } from 'react';

const changed = 'ez-navigation';
let pending: URL | null = null;
let replacePending = true;
let lastInput = { key: '', at: 0 };
const subscribe = (listener: () => void) => {
  window.addEventListener('popstate', listener);
  window.addEventListener(changed, listener);
  return () => { window.removeEventListener('popstate', listener); window.removeEventListener(changed, listener); };
};
const snapshot = () => window.location.search;

export function setUrlValues(values: Record<string, string | null>, replace = false) {
  if (!pending) {
    pending = new URL(window.location.href);
    replacePending = true;
    queueMicrotask(() => {
      const target = pending!;
      pending = null;
      if (target.href === window.location.href) return;
      window.history[replacePending ? 'replaceState' : 'pushState'](null, '', target);
      window.dispatchEvent(new Event(changed));
    });
  }
  replacePending = replacePending && replace;
  for (const [key, value] of Object.entries(values)) {
    if (value === null || value === '') pending.searchParams.delete(key);
    else pending.searchParams.set(key, value);
  }
}

export function useUrlState<T extends string>(key: string, initial: T, allowed?: readonly T[]): [T, Dispatch<SetStateAction<T>>] {
  const search = useSyncExternalStore(subscribe, snapshot);
  const read = (params: URLSearchParams): T => {
    const raw = params.get(key);
    return raw !== null && (!allowed || allowed.includes(raw as T)) ? raw as T : initial;
  };
  const value = read(new URLSearchParams(search));
  const set: Dispatch<SetStateAction<T>> = next => {
    const previous = read(pending?.searchParams || new URLSearchParams(window.location.search));
    const result = typeof next === 'function' ? next(previous) : next;
    if (result === previous) return;
    const now = Date.now();
    const replace = key === 'q' && lastInput.key === 'q' && now - lastInput.at < 700;
    lastInput = { key, at: now };
    const values: Record<string, string | null> = { [key]: result === initial ? null : result };
    if (key === 'monitor') values.tab = null;
    if (key === 'page') {
      for (const modal of ['edit', 'connection', 'confirm', 'confirm-monitor', 'push-url', 'card-dialog', 'card-edit']) values[modal] = null;
    }
    setUrlValues(values, replace);
  };
  return [value, set];
}

export function useUrlBoolean(key: string, initial = false): [boolean, Dispatch<SetStateAction<boolean>>] {
  const [raw, setRaw] = useUrlState(key, initial ? '1' : '0', ['0', '1']);
  return [raw === '1', next => setRaw(previous => {
    const result = typeof next === 'function' ? next(previous === '1') : next;
    return result ? '1' : '0';
  })];
}
