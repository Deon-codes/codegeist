import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SnapshotSource } from '../adapters/ports';
import { forecastProject } from '../engine/forecast';
import { emptyScenario } from '../engine/simulator';
import type { ProjectForecast, Scenario } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';

export interface Entry { snapshot: ProjectSnapshot; forecast: ProjectForecast }

export interface SavedPlan { name: string; scenario: Scenario }

interface Workspace {
  entries: Entry[];
  current: Entry;
  isDemo: boolean;
  selectProject(projectId: string): void;
  scenario: Scenario;
  setScenario(scenario: Scenario): void;
  savedPlans: SavedPlan[];
  /** Keeps the current scenario for comparison, for this visit only. */
  savePlan(): void;
}

const Context = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const value = useContext(Context);
  if (!value) throw new Error('useWorkspace needs a WorkspaceProvider.');
  return value;
}

function Notice({ children }: { children: ReactNode }) {
  return <main className="grid min-h-screen place-content-center justify-items-center gap-3 p-6 text-center">{children}</main>;
}

export function WorkspaceProvider({ source, initialProjectId, children }: { source: SnapshotSource; initialProjectId?: string; children: ReactNode }) {
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [scenarios, setScenarios] = useState<Record<string, Scenario>>({});
  const [plans, setPlans] = useState<Record<string, SavedPlan[]>>({});
  const [selected, setSelected] = useState(initialProjectId);

  useEffect(() => {
    let active = true;
    setError(null);
    source.loadAll().then(
      (loaded) => active && setSnapshots(loaded),
      (reason: unknown) => active && setError(reason instanceof Error ? reason.message : 'Unknown error'),
    );
    return () => { active = false; };
  }, [source, attempt]);

  const entries = useMemo(
    () => (snapshots ?? []).map((snapshot): Entry => ({ snapshot, forecast: forecastProject(snapshot) })),
    [snapshots],
  );
  const reload = () => setAttempt((n) => n + 1);

  if (error) {
    return (
      <Notice>
        <h1 className="text-xl font-semibold">Project data could not be loaded</h1>
        <p role="alert" className="text-muted">{error}</p>
        <button className="btn" onClick={reload}>Try again</button>
      </Notice>
    );
  }
  if (!snapshots) return <Notice><p role="status">Loading delivery forecasts…</p></Notice>;
  const current = entries.find((e) => e.snapshot.projectId === selected) ?? entries[0];
  if (!current) {
    return (
      <Notice>
        <h1 className="text-xl font-semibold">No projects yet</h1>
        <p className="text-muted">Projects appear here once they are shared with ChronoSync.</p>
        <button className="btn" onClick={reload}>Check again</button>
      </Notice>
    );
  }

  const { projectId } = current.snapshot;
  const scenario = scenarios[projectId] ?? emptyScenario();
  const savedPlans = plans[projectId] ?? [];
  const value: Workspace = {
    entries,
    current,
    isDemo: source.isDemo,
    selectProject: setSelected,
    scenario,
    setScenario: (scenario) => setScenarios((all) => ({ ...all, [projectId]: scenario })),
    savedPlans,
    savePlan: () => setPlans((all) => ({ ...all, [projectId]: [...savedPlans, { name: `Plan ${savedPlans.length + 1}`, scenario }] })),
  };
  return <Context value={value}>{children}</Context>;
}
