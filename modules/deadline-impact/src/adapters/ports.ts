import type { Alert } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import type { Commitment, Contribution } from '../types/shared';

/** Member 5: Jira tasks, links, people and approved deadlines, already authorised. */
export interface ProjectDataPort {
  readonly isDemo: boolean;
  listProjectIds(): Promise<string[]>;
  loadProject(projectId: string): Promise<Omit<ProjectSnapshot, 'commitments' | 'contributions'>>;
}

/** Member 1: `PersonalAdapter` from personal-execution already satisfies this. */
export interface CommitmentPort {
  commitments(): Promise<Commitment[]>;
}

/** Member 2: daily contribution updates. */
export interface ContributionPort {
  contributions(projectId: string): Promise<Contribution[]>;
}

/** Member 5: delivers alerts outside this page. Without it, alerts are in-app only. */
export interface AlertPort {
  send(alert: Alert): Promise<void>;
}

/** What the UI and the public module API read from. */
export interface SnapshotSource {
  readonly isDemo: boolean;
  loadAll(): Promise<ProjectSnapshot[]>;
  load(projectId: string): Promise<ProjectSnapshot>;
}

export function createSnapshotSource(ports: {
  projects: ProjectDataPort;
  commitments: CommitmentPort;
  contributions: ContributionPort;
}): SnapshotSource {
  const load = async (projectId: string): Promise<ProjectSnapshot> => {
    const [project, commitments, contributions] = await Promise.all([
      ports.projects.loadProject(projectId),
      ports.commitments.commitments(),
      ports.contributions.contributions(projectId),
    ]);
    return { ...project, commitments: commitments.filter((c) => c.projectId === projectId), contributions };
  };
  return {
    isDemo: ports.projects.isDemo,
    load,
    loadAll: async () => Promise.all((await ports.projects.listProjectIds()).map(load)),
  };
}
