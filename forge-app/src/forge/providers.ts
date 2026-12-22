import { forecastProject } from '../../../modules/deadline-impact/src/engine/forecast';
import { createSnapshotSource } from '../../../modules/deadline-impact/src/adapters/ports';
import { toDeliveryForecast } from '../../../modules/deadline-impact/src/services/deliveryForecast';
import type { CommitmentPort, ContributionPort, DeliveryForecast } from '../shared/models';
import { createForgeProjectDataPort, type ForgePortDeps } from './ports';

/**
 * Real Member 3 provider: Jira -> ProjectDataPort -> Member 3's engine -> DeliveryForecast.
 * Commitments and contributions come from ports so Members 1 and 2 can plug in.
 * Until their adapters exist the defaults are empty (the forecast then reports less evidence,
 * it does not invent any).
 */
export function createDeadlineProvider(
  deps: ForgePortDeps,
  ports: { commitments?: CommitmentPort; contributions?: ContributionPort } = {},
  now: () => string = () => new Date().toISOString(),
) {
  const source = createSnapshotSource({
    projects: createForgeProjectDataPort(deps),
    commitments: ports.commitments ?? { commitments: async () => [] },
    contributions: ports.contributions ?? { contributions: async () => [] },
  });
  return async (projectKey?: string): Promise<DeliveryForecast[]> => {
    const snapshots = projectKey ? [await source.load(projectKey)] : await source.loadAll();
    return snapshots.flatMap((s) => {
      // toDeliveryForecast returns null without an approved deadline: shown as "no forecast", never guessed.
      const f = toDeliveryForecast(s, forecastProject(s, { generatedAt: now() }));
      return f ? [f] : [];
    });
  };
}
