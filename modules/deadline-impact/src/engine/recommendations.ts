import type { ProjectForecast, Recommendation, RecoveryPlan, Scenario } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import { formatDate, workingDays } from './format';
import { applyScenario, emptyScenario, mergeScenarios, simulate } from './simulator';

const MAX_PLAN_STEPS = 5;
type Candidate = Omit<Recommendation, 'recoveredDays'>;

/** Every change worth testing on the tasks that currently set the finish date. */
function candidates(forecast: ProjectForecast, snapshot: ProjectSnapshot): Candidate[] {
  const byId = new Map(forecast.tasks.map((t) => [t.task.taskId, t]));
  const critical = forecast.tasks.filter((t) => t.isCritical && t.task.status !== 'done');
  const list: Candidate[] = [];

  for (const { task, waitsFor } of critical) {
    for (const b of snapshot.blockers.filter((item) => item.taskId === task.taskId && !item.resolved && item.expectedResolution)) {
      list.push({
        recommendationId: `resolve_blocker:${b.blockerId}`,
        kind: 'resolve_blocker',
        title: `Clear the blocker on ${task.key} now`,
        rationale: `${b.description} ${b.ownerName} owns it.`,
        scenario: { ...emptyScenario(), resolvedBlockerIds: [b.blockerId] },
        taskIds: [task.taskId],
        sources: [b.source],
      });
    }
    for (const d of snapshot.dependencies.filter((item) => item.to === task.taskId && item.type === 'soft' && byId.get(item.from)?.isCritical)) {
      const before = byId.get(d.from)!.task;
      list.push({
        recommendationId: `overlap:${d.dependencyId}`,
        kind: 'overlap',
        title: `Run ${task.key} in parallel with ${before.key}`,
        rationale: d.reason,
        scenario: { ...emptyScenario(), overlapDependencyIds: [d.dependencyId] },
        taskIds: [before.taskId, task.taskId],
        sources: [d.source],
      });
    }
    if (waitsFor?.kind === 'person') {
      const other = byId.get(waitsFor.id)!.task;
      list.push({
        recommendationId: `prioritise:${task.taskId}`,
        kind: 'prioritise',
        title: `Do ${task.key} before ${other.key}`,
        rationale: `Both need the same person, and ${task.key} sets the delivery date.`,
        scenario: { ...emptyScenario(), prioritisedTaskIds: [task.taskId] },
        taskIds: [task.taskId, other.taskId],
        sources: [task.source, other.source],
      });
    }
    for (const p of snapshot.people.filter((person) => person.team === task.team && !task.assigneeIds.includes(person.personId))) {
      const shared = { taskIds: [task.taskId], sources: [task.source] };
      if (task.assigneeIds.length === 1) {
        list.push({
          ...shared,
          recommendationId: `add_helper:${task.taskId}:${p.personId}`,
          kind: 'add_helper',
          title: `Have ${p.name} help on ${task.key}`,
          rationale: `${p.name} is on the ${task.team} team. Assumes two people work at 85% efficiency.`,
          scenario: { ...emptyScenario(), helpers: { [task.taskId]: [p.personId] } },
        });
      }
      if (waitsFor?.kind === 'person') {
        list.push({
          ...shared,
          recommendationId: `reassign:${task.taskId}:${p.personId}`,
          kind: 'reassign',
          title: `Move ${task.key} to ${p.name}`,
          rationale: `The current owner is busy with other work. ${p.name} is also on the ${task.team} team.`,
          scenario: { ...emptyScenario(), reassignTo: { [task.taskId]: p.personId } },
        });
      }
    }
  }
  return list;
}

/** Tests each candidate with the simulator and keeps only those that recover time. */
export function recommend(snapshot: ProjectSnapshot, forecast: ProjectForecast): Recommendation[] {
  if (!forecast.delayDays) return [];
  return candidates(forecast, snapshot)
    .map((c) => ({ ...c, recoveredDays: simulate(snapshot, c.scenario, forecast).recoveredDays ?? 0 }))
    .filter((r) => r.recoveredDays > 0)
    .sort((a, b) => b.recoveredDays - a.recoveredDays || a.recommendationId.localeCompare(b.recommendationId));
}

/**
 * Builds a combined plan one change at a time, always taking the change that
 * shortens the schedule most. Savings overlap, so every step is re-simulated.
 * If the date is still missed, it recommends asking for a new one.
 */
export function buildRecoveryPlan(snapshot: ProjectSnapshot, forecast: ProjectForecast): RecoveryPlan {
  const steps: Recommendation[] = [];
  let scenario: Scenario = emptyScenario();
  let current = forecast;
  const length = (f: ProjectForecast) => Math.max(0, ...f.tasks.map((t) => t.earliestFinish));

  while (current.delayDays && steps.length < MAX_PLAN_STEPS) {
    const changed = applyScenario(snapshot, scenario).snapshot;
    const best = candidates(current, changed)
      .map((candidate) => {
        const merged = mergeScenarios(scenario, candidate.scenario);
        const { after } = simulate(snapshot, merged, forecast);
        return { candidate, merged, after, saved: length(current) - length(after) };
      })
      // Partial days count here: two half-day savings make a whole one.
      .filter((option) => option.saved > 0.01)
      .sort((a, b) => b.saved - a.saved || a.candidate.recommendationId.localeCompare(b.candidate.recommendationId))[0];
    if (!best) break;
    steps.push({ ...best.candidate, recoveredDays: (current.delayDays ?? 0) - (best.after.delayDays ?? 0) });
    scenario = best.merged;
    current = best.after;
  }

  if (current.delayDays && current.predictedFinish) {
    steps.push({
      recommendationId: 'renegotiate',
      kind: 'renegotiate',
      title: `Ask the client to approve ${formatDate(current.predictedFinish)}`,
      rationale: `The available changes still leave the project ${workingDays(current.delayDays)} late.`,
      recoveredDays: 0,
      scenario: emptyScenario(),
      taskIds: [],
      sources: [],
    });
  }
  return { steps, scenario, remainingDelayDays: current.delayDays ?? 0 };
}
