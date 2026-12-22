import type { ModuleId, ModuleSnapshotMap } from './models';
import { MOCK } from './mock';

/**
 * Module integration point. Each member replaces their provider with a real one
 * (same return type) and registers it here. No other file needs to change.
 */
export interface ModuleContext {
  accountId: string;
  projectKey?: string;
}

export type ModuleProvider<M extends ModuleId> = (ctx: ModuleContext) => Promise<ModuleSnapshotMap[M]>;

type Providers = { [M in ModuleId]: ModuleProvider<M> };

const mockProvider = <M extends ModuleId>(id: M): ModuleProvider<M> => async (ctx) => {
  const rows = MOCK[id] as { projectKey: string }[];
  return (ctx.projectKey ? rows.filter((r) => r.projectKey === ctx.projectKey) : rows) as ModuleSnapshotMap[M];
};

export const providers: Providers = {
  'personal-execution': mockProvider('personal-execution'), // Member 1
  'daily-contribution': mockProvider('daily-contribution'), // Member 2
  'deadline-impact': mockProvider('deadline-impact'),       // Member 3
  'project-drift': mockProvider('project-drift'),           // Member 4
};

export function getSnapshot<M extends ModuleId>(id: M, ctx: ModuleContext): Promise<ModuleSnapshotMap[M]> {
  return providers[id](ctx);
}
