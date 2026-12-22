import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { buildDashboardData, type BaselineDashboardData, type DashboardDataset } from '../../../project-drift/src/dashboard/mock-report';
import type { ProjectSnapshot } from '../types/project';
import type { Commitment, IsoDate } from '../types/shared';
import { messageOf, request } from './auth';

export interface Assignment { taskId: string; assigneeId: string; priority: Commitment['priority']; dueDate: IsoDate | null; confirmationStatus: Commitment['confirmationStatus']; correctiveFor: string | null }
export interface LeadProject extends ProjectSnapshot { assignments: Assignment[] }
export interface DriftData extends DashboardDataset { checkedAt: string }
export interface AuditEntry { id: string; at: string; actorName: string; projectId: string; action: string; target: string; details: string }
interface Answer { revision: string; projects: LeadProject[]; drift: Record<string, DriftData> }

interface Lead {
  projects: LeadProject[];
  drift: Record<string, DriftData>;
  /** Drift results per project, newest baseline first. */
  driftReports: Record<string, BaselineDashboardData[]>;
  /** Sends a management action, then loads the result. Throws with a message for the person. */
  act<T>(projectId: string, path: string, body: unknown, method?: 'POST' | 'PATCH'): Promise<T>;
}
const Context = createContext<Lead | null>(null);
export function useLead(): Lead {
  const value = useContext(Context);
  if (!value) throw new Error('useLead needs a LeadProvider.');
  return value;
}
/** The day of the newest evidence, so a report made after an update counts it. */
export const checkedAt = (drift: DriftData) => drift.evidence.reduce((latest, e) => (e.recordedAt > latest ? e.recordedAt : latest), drift.checkedAt);

/** The projects this person leads, straight from the server, kept fresh while the page is open. */
export function LeadProvider({ children }: { children: ReactNode }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [driftReports, setReports] = useState<Lead['driftReports']>({});
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const next = await request<Answer>('lead/projects');
      setAnswer((old) => (old?.revision === next.revision ? old : next));
      setError(null);
    } catch (reason) { setError(messageOf(reason)); }
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 5000);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (!answer) return;
    let active = true;
    void Promise.all(Object.entries(answer.drift).map(async ([id, d]) => [id, await buildDashboardData(d, checkedAt(d))] as const))
      .then((all) => { if (active) setReports(Object.fromEntries(all)); });
    return () => { active = false; };
  }, [answer]);
  const act = useCallback(async <T,>(projectId: string, path: string, body: unknown, method: 'POST' | 'PATCH' = 'POST') => {
    const result = await request<T>(`lead/projects/${projectId}/${path}`, method, body);
    await load();
    return result;
  }, [load]);
  const value = useMemo(() => answer && { projects: answer.projects, drift: answer.drift, driftReports, act }, [answer, driftReports, act]);

  if (!value) {
    return (
      <div className="grid h-full place-content-center justify-items-center gap-3 p-6 text-center">
        {error ? <><p role="alert">{error}</p><button className="btn" onClick={() => void load()}>Try again</button></> : <p role="status" className="text-muted">Loading your projects…</p>}
      </div>
    );
  }
  return (
    <Context value={value}>
      {error && <p role="alert" className="mx-6 rounded-xl bg-warn-soft px-3.5 py-2 text-[13px] text-warn-text">New data could not be loaded. {error}</p>}
      {children}
    </Context>
  );
}
