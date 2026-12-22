import type { ModuleId, ModuleSnapshotMap } from './models';
import { mockCommitments, mockContributions, mockDriftFindings, mockForecasts } from './mock';

/**
 * Module integration point. Each member replaces their provider with a real one
 * (same return type). The shell never needs to change.
 */
export interface ModuleContext {
  accountId: string;
  projectKey?: string;
}

export type ModuleProvider<M extends ModuleId> = (ctx: ModuleContext) => Promise<ModuleSnapshotMap[M]>;
export type Providers = { [M in ModuleId]: ModuleProvider<M> };

const byProject = <T extends { projectId: string | null }>(rows: T[], key?: string) =>
  key ? rows.filter((r) => r.projectId === key) : rows;

export const defaultProviders: Providers = {
  'personal-execution': async (ctx) => byProject(mockCommitments(), ctx.projectKey), // Member 1
  'daily-contribution': async (ctx) => byProject(mockContributions(), ctx.projectKey), // Member 2
  'deadline-impact': async (ctx) => byProject(mockForecasts(), ctx.projectKey), // Member 3 (real one: forge/providers.ts)
  'project-drift': async (ctx) => byProject(await mockDriftFindings(), ctx.projectKey), // Member 4
};

export function getSnapshot<M extends ModuleId>(id: M, ctx: ModuleContext, providers: Providers = defaultProviders) {
  return providers[id](ctx);
}
