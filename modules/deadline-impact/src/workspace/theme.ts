import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'chronosync-theme';
const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

/** Storage can be blocked inside an iframe. The theme then lasts for this visit only. */
function saved(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
/** Call before the first render, so the page never flashes the wrong theme. */
export function startTheme() {
  const choice = saved();
  document.documentElement.dataset.theme = choice === 'light' || choice === 'dark' ? choice : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function choose(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* see saved() */ }
  listeners.forEach((notify) => notify());
}
export function useTheme(): [Theme, (theme: Theme) => void] {
  const theme = useSyncExternalStore((notify) => { listeners.add(notify); return () => listeners.delete(notify); }, read);
  return [theme, choose];
}
