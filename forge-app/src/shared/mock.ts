import { forecastProject, } from '../../../modules/deadline-impact/src/engine/forecast';
import { DEMO_PROJECTS } from '../../../modules/deadline-impact/src/fixtures/demo';
import { toDeliveryForecast } from '../../../modules/deadline-impact/src/services/deliveryForecast';
import { buildMockDashboardData } from '../../../modules/project-drift/src/dashboard/mock-report';
import type { ModuleSnapshotMap } from './models';

/**
 * Demo data built from the modules' own fixtures, so every shape is the real one.
 * Used until a real provider is registered and whenever a site has no data yet.
 */
export function mockCommitments(): ModuleSnapshotMap['personal-execution'] {
  return DEMO_PROJECTS.flatMap((p) => p.commitments);
}

export function mockContributions(): ModuleSnapshotMap['daily-contribution'] {
  return DEMO_PROJECTS.flatMap((p) => p.contributions);
}

export function mockForecasts(generatedAt = new Date().toISOString()): ModuleSnapshotMap['deadline-impact'] {
  return DEMO_PROJECTS.flatMap((p) => {
    const f = toDeliveryForecast(p, forecastProject(p, { generatedAt }));
    return f ? [f] : [];
  });
}

export async function mockDriftFindings(): Promise<ModuleSnapshotMap['project-drift']> {
  const baselines = await buildMockDashboardData();
  return baselines[baselines.length - 1]?.report.findings ?? [];
}
