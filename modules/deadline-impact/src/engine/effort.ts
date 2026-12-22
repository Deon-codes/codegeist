import type { ProjectSnapshot, Task } from '../types/project';
import type { EffortBasis } from '../types/forecast';
import type { Contribution } from '../types/shared';

export interface Effort {
  hours: number;
  basis: EffortBasis;
  progressPercent: number;
}

const MIN_VELOCITY_SAMPLES = 3;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Hours actually spent per estimated hour on finished tasks. 1.2 means work has
 * taken 20% longer than estimated. Needs three finished tasks with both numbers.
 */
export function historicalVelocity(tasks: Task[]): { factor: number; sampleSize: number } {
  const samples = tasks.filter((t) => t.status === 'done' && (t.estimateHours ?? 0) > 0 && (t.spentHours ?? 0) > 0);
  if (samples.length < MIN_VELOCITY_SAMPLES) return { factor: 1, sampleSize: samples.length };
  const spent = samples.reduce((sum, t) => sum + t.spentHours!, 0);
  const estimated = samples.reduce((sum, t) => sum + t.estimateHours!, 0);
  return { factor: clamp(spent / estimated, 0.5, 2), sampleSize: samples.length };
}

export function latestContribution(
  snapshot: ProjectSnapshot,
  task: Task,
  has: (c: Contribution) => boolean = () => true,
): Contribution | null {
  return (
    snapshot.contributions
      .filter((c) => c.projectId === snapshot.projectId && c.jiraIssueKey === task.key && c.date <= snapshot.asOf && has(c))
      .sort((a, b) => b.date.localeCompare(a.date))[0] ?? null
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

/**
 * Remaining hours per task, from the most to the least direct evidence:
 * the newer of a daily update and Jira's remaining estimate, then estimate and
 * progress, then the estimate alone, then a typical task size (flagged).
 * Velocity scales only figures derived from the original estimate.
 */
export function resolveEffort(snapshot: ProjectSnapshot, velocityFactor: number): Map<string, Effort> {
  const known = snapshot.tasks.flatMap((t) => ((t.estimateHours ?? 0) > 0 ? [t.estimateHours!] : []));
  const typical = known.length >= MIN_VELOCITY_SAMPLES ? median(known) : null;

  return new Map(
    snapshot.tasks.map((task): [string, Effort] => {
      if (task.status === 'done') return [task.taskId, { hours: 0, basis: 'done', progressPercent: 100 }];

      const withHours = latestContribution(snapshot, task, (c) => c.remainingEffortHours !== undefined);
      const withProgress = latestContribution(snapshot, task, (c) => c.progressPercent !== undefined);
      const updated = task.updatedAt.slice(0, 10);
      const newer = <T>(update: Contribution | null, fromUpdate: T | undefined, fromJira: T | null): T | null =>
        fromUpdate !== undefined && update && (fromJira === null || update.date >= updated) ? fromUpdate : fromJira;

      const reported = newer(withProgress, withProgress?.progressPercent, task.progressPercent);
      const remaining = newer(withHours, withHours?.remainingEffortHours, task.remainingHours);
      const estimate = (task.estimateHours ?? 0) > 0 ? task.estimateHours : null;
      const derived =
        remaining !== null && estimate !== null && task.status === 'in_progress'
          ? ((estimate - remaining) / estimate) * 100
          : 0;
      const progressPercent = clamp(reported ?? derived, 0, 100);
      const result = (hours: number, basis: EffortBasis): [string, Effort] => [
        task.taskId,
        { hours: Math.max(0, hours), basis, progressPercent },
      ];

      if (remaining !== null) {
        const fromUpdate = withHours?.remainingEffortHours === remaining && withHours.date >= updated;
        return result(remaining, fromUpdate ? 'contribution' : 'jira_remaining');
      }
      if (estimate !== null) {
        return reported !== null
          ? result(estimate * (1 - progressPercent / 100) * velocityFactor, 'progress')
          : result(estimate * velocityFactor, 'estimate');
      }
      return typical !== null ? result(typical * velocityFactor, 'assumed') : result(0, 'missing');
    }),
  );
}
