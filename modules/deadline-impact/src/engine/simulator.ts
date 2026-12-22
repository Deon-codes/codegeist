import type { ProjectForecast, Scenario, SimulationResult } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import { workingDaysLate } from './calendar';
import { forecastProject } from './forecast';

export const emptyScenario = (): Scenario => ({
  remainingHours: {},
  overlapDependencyIds: [],
  resolvedBlockerIds: [],
  helpers: {},
  reassignTo: {},
  prioritisedTaskIds: [],
});

export const isEmptyScenario = (s: Scenario): boolean =>
  !Object.keys(s.remainingHours).length && !s.overlapDependencyIds.length && !s.resolvedBlockerIds.length &&
  !Object.values(s.helpers).some((ids) => ids.length) && !Object.keys(s.reassignTo).length && !s.prioritisedTaskIds.length;

export function mergeScenarios(a: Scenario, b: Scenario): Scenario {
  const union = (x: string[], y: string[]) => [...new Set([...x, ...y])];
  const helpers = { ...a.helpers };
  for (const [taskId, ids] of Object.entries(b.helpers)) helpers[taskId] = union(helpers[taskId] ?? [], ids);
  return {
    remainingHours: { ...a.remainingHours, ...b.remainingHours },
    overlapDependencyIds: union(a.overlapDependencyIds, b.overlapDependencyIds),
    resolvedBlockerIds: union(a.resolvedBlockerIds, b.resolvedBlockerIds),
    helpers,
    reassignTo: { ...a.reassignTo, ...b.reassignTo },
    prioritisedTaskIds: union(a.prioritisedTaskIds, b.prioritisedTaskIds),
  };
}

/** Applies a scenario to a copy. Invalid changes are dropped and explained. */
export function applyScenario(snapshot: ProjectSnapshot, scenario: Scenario): { snapshot: ProjectSnapshot; rejected: string[] } {
  const rejected: string[] = [];
  const next = structuredClone(snapshot);
  const openTask = (taskId: string) => next.tasks.find((t) => t.taskId === taskId && (t.status === 'todo' || t.status === 'in_progress'));

  for (const id of scenario.overlapDependencyIds) {
    const dependency = next.dependencies.find((d) => d.dependencyId === id);
    if (!dependency) rejected.push(`Unknown dependency ${id}.`);
    else if (dependency.type === 'hard') rejected.push(`These tasks cannot overlap: ${dependency.reason}`);
    else next.dependencies = next.dependencies.filter((d) => d !== dependency);
  }
  for (const id of scenario.resolvedBlockerIds) {
    const blocker = next.blockers.find((b) => b.blockerId === id);
    if (blocker) blocker.resolved = true;
    else rejected.push(`Unknown blocker ${id}.`);
  }
  for (const [taskId, hours] of Object.entries(scenario.remainingHours)) {
    const task = openTask(taskId);
    if (!task) rejected.push('Only open tasks can have their remaining effort changed.');
    else if (!Number.isFinite(hours) || hours < 0) rejected.push(`${task.key}: remaining hours must be zero or more.`);
    else {
      // The typed figure replaces what daily updates reported, but keeps their progress.
      const progress = next.contributions.filter((c) => c.jiraIssueKey === task.key && c.progressPercent !== undefined).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (progress) task.progressPercent = progress.progressPercent!;
      next.contributions = next.contributions.filter((c) => c.jiraIssueKey !== task.key);
      task.remainingHours = hours;
    }
  }
  const known = new Set(next.people.map((p) => p.personId));
  for (const [taskId, personId] of Object.entries(scenario.reassignTo)) {
    const task = openTask(taskId);
    if (task && known.has(personId)) task.assigneeIds = [personId];
    else rejected.push('Work can only be reassigned to someone on the project, on an open task.');
  }
  for (const [taskId, helperIds] of Object.entries(scenario.helpers)) {
    if (!helperIds.length) continue;
    const task = openTask(taskId);
    if (task && helperIds.every((id) => known.has(id))) task.assigneeIds = [...new Set([...task.assigneeIds, ...helperIds])];
    else rejected.push('Helpers must be on the project, and the task must be open.');
  }
  return { snapshot: next, rejected };
}

/** Compares the project before and after a scenario. Never writes anywhere. */
export function simulate(snapshot: ProjectSnapshot, scenario: Scenario, before: ProjectForecast = forecastProject(snapshot)): SimulationResult {
  const applied = applyScenario(snapshot, scenario);
  const after = forecastProject(applied.snapshot, { prioritisedTaskIds: scenario.prioritisedTaskIds });
  return {
    before,
    after,
    recoveredDays: before.predictedFinish && after.predictedFinish ? workingDaysLate(after.predictedFinish, before.predictedFinish, snapshot.calendar) : null,
    rejected: applied.rejected,
  };
}
