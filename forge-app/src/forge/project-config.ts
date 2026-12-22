import type { ProjectConfig } from '../shared/models';
import type { Store } from './store';

const key = (projectKey: string) => `config:${projectKey}`;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export function createProjectConfigService(store: Store, now: () => string) {
  return {
    get: (projectKey: string) => store.get<ProjectConfig>(key(projectKey)),

    /** Records the client-approved deadline. The first approved record is the baseline; the latest one applies. */
    async setApprovedDeadline(input: { projectKey: string; client: string; managerAccountId: string; date: string; reason: string; approvedBy: string; sourceUrl: string }) {
      if (!isDate(input.date)) throw new Error('Deadline must be a date like 2027-01-31.');
      if (!input.projectKey.trim()) throw new Error('Choose a project.');
      const current = (await store.get<ProjectConfig>(key(input.projectKey))) ?? {
        projectKey: input.projectKey, client: '', managerAccountId: '', milestones: [], deadlines: [],
      };
      const next: ProjectConfig = {
        ...current,
        client: input.client.trim() || current.client,
        managerAccountId: input.managerAccountId || current.managerAccountId,
        deadlines: [...current.deadlines, {
          date: input.date, recordedAt: now(), approved: true, approvedBy: input.approvedBy,
          reason: input.reason.trim() || 'Approved in ChronoSync', sourceUrl: input.sourceUrl,
        }],
      };
      await store.set(key(input.projectKey), next);
      return next;
    },

    async put(config: ProjectConfig) { await store.set(key(config.projectKey), config); return config; },
  };
}
