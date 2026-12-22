import type { SnapshotSource } from '../adapters/ports';
import { forecastProject } from '../engine/forecast';
import { buildRecoveryPlan } from '../engine/recommendations';
import type { ProjectForecast } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import type { DeliveryForecast } from '../types/shared';

/**
 * Converts the full forecast to the contract shared with Members 2 and 4.
 * Returns null when no deadline was ever approved, because the contract
 * requires one and inventing a date would mislead its readers.
 */
export function toDeliveryForecast(snapshot: ProjectSnapshot, forecast: ProjectForecast): DeliveryForecast | null {
  if (!forecast.baselineDeadline || !forecast.approvedDeadline) return null;
  const keyOf = (id: string) => snapshot.tasks.find((t) => t.taskId === id)?.key ?? id;
  const open = new Set(forecast.tasks.filter((t) => t.task.status !== 'done').map((t) => t.task.taskId));
  const evidence = [...forecast.rootCauses, ...forecast.risks].flatMap((item) => item.sources.map((s) => s.url));
  return {
    forecastId: `${snapshot.projectId}:${snapshot.asOf}`,
    projectId: snapshot.projectId,
    baselineDeadline: forecast.baselineDeadline,
    approvedDeadline: forecast.approvedDeadline,
    predictedCompletionDate: forecast.predictedFinish,
    predictedDelayDays: forecast.delayDays,
    riskLevel: forecast.riskLevel,
    criticalPath: forecast.criticalPath.map(keyOf),
    blockedTasks: [...new Set(snapshot.blockers.filter((b) => !b.resolved && open.has(b.taskId)).map((b) => keyOf(b.taskId)))],
    impactedMilestones: forecast.milestones.filter((m) => m.delayDays).map((m) => m.name),
    rootCauses: forecast.rootCauses.map((c) => c.summary),
    recommendations: buildRecoveryPlan(snapshot, forecast).steps.map((s) => s.title),
    evidenceReferences: [...new Set(evidence)],
    generatedAt: forecast.generatedAt,
  };
}

/** Entry point for other modules. */
export function createDeadlineImpactModule(source: SnapshotSource, now: () => string = () => new Date().toISOString()) {
  return {
    async getForecast(projectId: string): Promise<DeliveryForecast | null> {
      const snapshot = await source.load(projectId);
      return toDeliveryForecast(snapshot, forecastProject(snapshot, { generatedAt: now() }));
    },
  };
}
