import { api, type User } from './api';

export type BrowserSession = User & { logout_guard: string };
const storageKey = 'hvc-reload';
const reloadWindow = 60_000;

export function consumeReloadGuard() {
  try {
    const saved = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const activation = (window as Window & { navigation?: { activation?: { navigationType: string } } }).navigation?.activation;
    if (navigation?.type !== 'reload' || (activation && activation.navigationType !== 'reload') || !saved) return undefined;
    const { guard, until } = JSON.parse(saved) as { guard?: string; until?: number };
    return typeof guard === 'string' && typeof until === 'number' && until > Date.now() ? guard : undefined;
  } catch {
    return undefined;
  }
}

export function trackBrowserSession(guard: string) {
  function departing() {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify({ guard, until: Date.now() + reloadWindow }));
    } catch { /* Departure still suspends the session when storage is unavailable. */ }
    void api('/auth/browser-session/depart', { method: 'POST', body: { guard }, keepalive: true }).catch(() => {});
  }
  window.addEventListener('pagehide', departing);
  return () => window.removeEventListener('pagehide', departing);
}
