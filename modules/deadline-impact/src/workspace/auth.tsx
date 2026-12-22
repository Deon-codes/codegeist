import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface Me {
  user: { id: string; name: string; email: string; role: 'EMPLOYEE' | 'PROJECT_LEAD' };
  workspaces: ('lead' | 'employee')[];
  permissions: string[];
  projects: { id: string; key: string; name: string; access: 'lead' | 'member' }[];
  managedProjectIds: string[];
  demo: boolean;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}
/** Calls the ChronoSync server. The session is an HttpOnly cookie, so this page never holds it. */
export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method, credentials: 'same-origin',
      ...(method !== 'GET' && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }),
    });
  } catch { throw new ApiError('The ChronoSync server cannot be reached.', 0); }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data as T;
  if (data?.code === 'signed_out') window.dispatchEvent(new Event('chronosync:signed-out'));
  throw new ApiError(data?.error ?? 'The ChronoSync server cannot be reached.', response.status, data?.code);
}
export const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : 'Something went wrong. Try again.');

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'out'; ended: boolean } | { status: 'in'; me: Me };
interface Auth { state: State; refresh(): Promise<void>; signOut(): Promise<void> }
const Context = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const value = useContext(Context);
  if (!value) throw new Error('useAuth needs an AuthProvider.');
  return value;
}
export function useMe(): Me {
  const { state } = useAuth();
  if (state.status !== 'in') throw new Error('Nobody is signed in.');
  return state.me;
}

/** The page only shows what the server says about the signed-in person. The server checks every call again. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const refresh = useCallback(async () => {
    try {
      const me = await request<Me>('auth/me');
      // The same answer keeps the same object, so nothing on screen reloads.
      setState((old) => (old.status === 'in' && JSON.stringify(old.me) === JSON.stringify(me) ? old : { status: 'in', me }));
    } catch (reason) {
      const signedOut = reason instanceof ApiError && reason.status === 401;
      setState((old) => (signedOut ? { status: 'out', ended: old.status === 'in' || (old.status === 'out' && old.ended) } : old.status === 'in' ? old : { status: 'error', message: messageOf(reason) }));
    }
  }, []);
  const signOut = useCallback(async () => {
    await request('auth/logout', 'POST');
    location.hash = '#/login';
    setState({ status: 'out', ended: false });
  }, []);
  useEffect(() => {
    void refresh();
    const ended = () => setState((old) => (old.status === 'in' ? { status: 'out', ended: true } : old));
    // Background refreshes do not count as activity on the server, so real use reports itself, at most once a minute.
    let last = Date.now();
    const active = () => { if (Date.now() - last > 60_000) { last = Date.now(); void refresh(); } };
    // Someone may have signed in or out in another tab.
    const seen = () => { if (document.visibilityState === 'visible') { last = Date.now(); void refresh(); } };
    window.addEventListener('chronosync:signed-out', ended);
    window.addEventListener('pointerdown', active);
    window.addEventListener('keydown', active);
    document.addEventListener('visibilitychange', seen);
    return () => {
      window.removeEventListener('chronosync:signed-out', ended);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [refresh]);
  const value = useMemo(() => ({ state, refresh, signOut }), [state, refresh, signOut]);
  return <Context value={value}>{children}</Context>;
}
