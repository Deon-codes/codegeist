import type { DataIssue, MilestoneForecast, ProjectForecast, ScheduleVariance, TaskForecast } from '../types/forecast';
import type { DeadlineRecord, ProjectSnapshot, Task } from '../types/project';
import type { IsoDate, IsoTimestamp } from '../types/shared';
import {
  finishDateOf, startDateOf, wholeDays, workingDaysBetween, workingDaysLate, workingDaysThrough,
} from './calendar';
import { buildGraph, findCycle } from './dependencyGraph';
import { plural } from './format';
import { historicalVelocity, resolveEffort, type Effort } from './effort';
import { classifyRisk, collectRisks, findRootCauses } from './riskEngine';
import { scheduleWork } from './scheduler';

/** Two people sharing a task lose some time to coordination. A planning assumption. */
export const SHARED_WORK_EFFICIENCY = 0.85;
export const DEFAULT_HOURS_PER_DAY = 8;
/** Above this share of open tasks without an estimate, no date is given. */
export const MAX_ASSUMED_SHARE = 1 / 3;

export interface ForecastOptions {
  generatedAt?: IsoTimestamp;
  prioritisedTaskIds?: string[];
}

/** Baseline, currently approved, and latest unapproved deadline. */
export function resolveDeadlines(records: DeadlineRecord[]) {
  const ordered = [...records].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const approved = ordered.filter((r) => r.approved);
  const current = approved.at(-1) ?? null;
  const proposed = ordered.filter((r) => !r.approved && (!current || r.recordedAt > current.recordedAt)).at(-1) ?? null;
  return { baseline: approved[0] ?? null, approved: current, proposed };
}

export function taskDuration(task: Task, hours: number, snapshot: ProjectSnapshot): number {
  if (hours <= 0) return 0;
  const people = task.assigneeIds.length
    ? task.assigneeIds.map((id) => snapshot.people.find((p) => p.personId === id)?.hoursPerDay ?? DEFAULT_HOURS_PER_DAY)
    : [DEFAULT_HOURS_PER_DAY];
  const perDay = people.reduce((sum, h) => sum + h, 0) * (people.length > 1 ? SHARED_WORK_EFFICIENCY : 1);
  if (perDay <= 0) throw new Error(`${task.key} is assigned to someone with no available hours.`);
  return hours / perDay;
}

function plannedPercent(task: Task, snapshot: ProjectSnapshot): number | null {
  if (!task.plannedStart || !task.plannedFinish || task.plannedFinish < task.plannedStart) return null;
  const { calendar, asOf } = snapshot;
  if (asOf <= task.plannedStart) return 0;
  const total = workingDaysThrough(task.plannedStart, task.plannedFinish, calendar);
  if (total <= 0) return asOf > task.plannedFinish ? 100 : 0;
  return Math.min(100, (workingDaysBetween(task.plannedStart, asOf, calendar) / total) * 100);
}

function scheduleVariance(tasks: TaskForecast[]): ScheduleVariance | null {
  const planned = tasks.filter((t) => t.plannedPercent !== null && (t.task.estimateHours ?? 0) > 0);
  const total = planned.reduce((sum, t) => sum + t.task.estimateHours!, 0);
  if (total === 0) return null;
  const weigh = (pick: (t: TaskForecast) => number) =>
    planned.reduce((sum, t) => sum + pick(t) * t.task.estimateHours!, 0) / total;
  const actualPercent = weigh((t) => t.progressPercent);
  const expected = weigh((t) => t.plannedPercent!);
  return { actualPercent, plannedPercent: expected, points: actualPercent - expected };
}

function checkData(snapshot: ProjectSnapshot, efforts: Map<string, Effort>): DataIssue[] {
  const issues: DataIssue[] = [];
  const add = (issueId: string, severity: DataIssue['severity'], message: string, tasks: Task[] = []) =>
    issues.push({ issueId, severity, message, taskIds: tasks.map((t) => t.taskId) });
  const keys = (tasks: Task[]) => tasks.map((t) => t.key).join(', ');
  const byId = new Map(snapshot.tasks.map((t) => [t.taskId, t]));
  const open = snapshot.tasks.filter((t) => t.status === 'todo' || t.status === 'in_progress');
  const inScope = snapshot.tasks.filter((t) => t.status !== 'deferred');

  if (inScope.length === 0) add('no-tasks', 'blocking', 'This project has no tasks to forecast.');

  const cycle = findCycle(buildGraph(open.map((t) => t.taskId), snapshot.dependencies));
  if (cycle) {
    const tasks = cycle.map((id) => byId.get(id)!);
    add('cycle', 'blocking', `Circular dependency: ${tasks.map((t) => t.key).join(' → ')}. Remove one link in Jira.`, tasks.slice(1));
  }

  const missing = open.filter((t) => ['assumed', 'missing'].includes(efforts.get(t.taskId)!.basis));
  if (missing.length) {
    const cannotAssume = missing.some((t) => efforts.get(t.taskId)!.basis === 'missing');
    const tooMany = cannotAssume || missing.length / open.length > MAX_ASSUMED_SHARE;
    add(
      'missing-estimates',
      tooMany ? 'blocking' : 'note',
      tooMany
        ? `${missing.length} of ${open.length} open tasks have no estimate (${keys(missing)}). Add estimates to get a forecast.`
        : `No estimate on ${keys(missing)}. The project's typical task size is used instead.`,
      missing,
    );
  }

  const unassigned = open.filter((t) => t.assigneeIds.length === 0);
  if (unassigned.length) add('unassigned', 'note', `Nobody is assigned to ${keys(unassigned)}. The forecast assumes someone is free to start.`, unassigned);

  const known = new Set(snapshot.people.map((p) => p.personId));
  const noCapacity = open.filter((t) => t.assigneeIds.some((id) => !known.has(id)));
  if (noCapacity.length) add('unknown-capacity', 'note', `Working hours are unknown for people on ${keys(noCapacity)}. ${DEFAULT_HOURS_PER_DAY} hours a day is assumed.`, noCapacity);

  const undated = snapshot.blockers.filter((b) => !b.resolved && !b.expectedResolution && open.some((t) => t.taskId === b.taskId));
  if (undated.length) {
    const tasks = [...new Set(undated.map((b) => byId.get(b.taskId)!))];
    add('undated-blockers', 'note', `The blocker on ${keys(tasks)} has no resolution date, so the forecast is a best case.`, tasks);
  }

  const deferred = snapshot.tasks.filter((t) => t.status === 'deferred');
  if (deferred.length) add('deferred', 'note', `${keys(deferred)} ${deferred.length > 1 ? 'are' : 'is'} deferred and not in this forecast. Check that the client approved it.`, deferred);

  const orphaned = snapshot.dependencies.filter((d) => !byId.has(d.from) || !byId.has(d.to));
  if (orphaned.length) add('unknown-links', 'note', `${plural(orphaned.length, 'dependency link')} to work outside this project, so not used.`);

  const issueKeys = new Set(snapshot.tasks.map((t) => t.key));
  const unlinked = snapshot.commitments.filter((c) => c.confirmationStatus === 'confirmed' && c.status === 'open' && !issueKeys.has(c.jiraIssueKey ?? ''));
  if (unlinked.length) add('unlinked-commitments', 'note', `${plural(unlinked.length, 'confirmed meeting commitment')} without a Jira task here: ${unlinked.map((c) => `"${c.title}"`).join(', ')}.`);
  const unconfirmed = snapshot.commitments.filter((c) => c.confirmationStatus === 'pending' || c.confirmationStatus === 'clarification');
  if (unconfirmed.length) add('unconfirmed-commitments', 'note', `${plural(unconfirmed.length, 'meeting commitment')} waiting for confirmation, so not used.`);

  if (!resolveDeadlines(snapshot.deadlines).approved) add('no-deadline', 'blocking', 'No approved deadline is recorded, so delay cannot be measured.');
  return issues;
}

/** Forecasts one project. Pure: the same snapshot always gives the same result. */
export function forecastProject(snapshot: ProjectSnapshot, options: ForecastOptions = {}): ProjectForecast {
  const { asOf, calendar } = snapshot;
  const velocity = historicalVelocity(snapshot.tasks);
  const efforts = resolveEffort(snapshot, velocity.factor);
  const deadlines = resolveDeadlines(snapshot.deadlines);
  const dataIssues = checkData(snapshot, efforts);
  const inScope = snapshot.tasks.filter((t) => t.status !== 'deferred');
  const open = inScope.filter((t) => t.status !== 'done');
  const canSchedule = !dataIssues.some((i) => i.severity === 'blocking' && i.issueId !== 'no-deadline');

  const openBlockers = snapshot.blockers.filter((b) => !b.resolved);
  const releaseOf = (taskId: string) =>
    Math.max(0, ...openBlockers.flatMap((b) => (b.taskId === taskId && b.expectedResolution ? [workingDaysBetween(asOf, b.expectedResolution, calendar)] : [])));
  const durations = new Map(open.map((t) => [t.taskId, taskDuration(t, efforts.get(t.taskId)!.hours, snapshot)]));
  const schedule = canSchedule
    ? scheduleWork(
        open.map((t) => ({
          id: t.taskId,
          duration: durations.get(t.taskId)!,
          release: releaseOf(t.taskId),
          people: t.assigneeIds,
          inProgress: t.status === 'in_progress',
          prioritised: options.prioritisedTaskIds?.includes(t.taskId) ?? false,
        })),
        snapshot.dependencies,
      )
    : null;

  const tasks = inScope.map((task): TaskForecast => {
    const effort = efforts.get(task.taskId)!;
    const timing = schedule?.constrained.timings.get(task.taskId);
    const forecastFinish = task.status === 'done' ? task.actualFinish : timing ? finishDateOf(asOf, timing.earliestFinish, calendar) : null;
    return {
      task,
      remainingHours: effort.hours,
      effortBasis: effort.basis,
      progressPercent: effort.progressPercent,
      plannedPercent: plannedPercent(task, snapshot),
      durationDays: durations.get(task.taskId) ?? 0,
      earliestStart: timing?.earliestStart ?? 0,
      earliestFinish: timing?.earliestFinish ?? 0,
      latestStart: timing?.latestStart ?? 0,
      latestFinish: timing?.latestFinish ?? 0,
      slackDays: timing?.slack ?? 0,
      isCritical: timing?.isCritical ?? false,
      forecastStart: task.actualStart ?? (timing ? startDateOf(asOf, timing.earliestStart, calendar) : null),
      forecastFinish,
      varianceDays: forecastFinish && task.plannedFinish ? workingDaysLate(task.plannedFinish, forecastFinish, calendar) : null,
      ownSlipDays: 0,
      waitsFor: schedule?.waitsFor.get(task.taskId) ?? null,
    };
  });

  // Whatever a task's latest prerequisite does not explain, the task added itself.
  const byId = new Map(tasks.map((t) => [t.task.taskId, t]));
  const graph = buildGraph(inScope.map((t) => t.taskId), snapshot.dependencies);
  for (const t of tasks) {
    const before = [...graph.predecessors.get(t.task.taskId)!, ...(t.waitsFor?.kind === 'person' ? [t.waitsFor.id] : [])];
    const inherited = Math.max(0, ...before.map((id) => byId.get(id)!.varianceDays ?? 0));
    t.ownSlipDays = Math.max(0, (t.varianceDays ?? 0) - inherited);
  }

  const latestOf = (list: TaskForecast[]): IsoDate | null => {
    if (list.length === 0 || list.some((t) => t.forecastFinish === null)) return null;
    return list.map((t) => t.forecastFinish!).sort().at(-1)!;
  };
  const predictedFinish = canSchedule ? latestOf(tasks) : null;
  const approvedDeadline = deadlines.approved?.date ?? null;
  const signedDelay = predictedFinish && approvedDeadline ? workingDaysLate(approvedDeadline, predictedFinish, calendar) : null;
  const delayDays = signedDelay === null ? null : Math.max(0, signedDelay);

  const milestones = snapshot.milestones.map((m): MilestoneForecast => {
    const forecastDate = latestOf(tasks.filter((t) => m.taskIds.includes(t.task.taskId)));
    return {
      milestoneId: m.milestoneId,
      name: m.name,
      committedDate: m.committedDate,
      forecastDate,
      delayDays: forecastDate ? Math.max(0, workingDaysLate(m.committedDate, forecastDate, calendar)) : null,
      taskIds: m.taskIds,
    };
  });

  const criticalPath: string[] = [];
  if (schedule && open.length) {
    let current: string | undefined = tasks
      .filter((t) => t.task.status !== 'done')
      .sort((a, b) => b.earliestFinish - a.earliestFinish || a.task.key.localeCompare(b.task.key))[0]!.task.taskId;
    while (current && !criticalPath.includes(current)) {
      criticalPath.unshift(current);
      const wait: TaskForecast['waitsFor'] = byId.get(current)!.waitsFor;
      current = wait && wait.kind !== 'blocker' ? wait.id : undefined;
    }
  }

  const base: ProjectForecast = {
    projectId: snapshot.projectId,
    generatedAt: options.generatedAt ?? `${asOf}T00:00:00.000Z`,
    status: canSchedule && approvedDeadline ? 'ok' : 'insufficient_data',
    baselineDeadline: deadlines.baseline?.date ?? null,
    approvedDeadline,
    proposedDeadline: deadlines.proposed?.date ?? null,
    predictedFinish,
    durationDays: schedule ? wholeDays(schedule.constrained.duration) : null,
    availableDays: approvedDeadline ? Math.max(0, workingDaysThrough(asOf, approvedDeadline, calendar)) : null,
    delayDays,
    unlimitedCapacityFinish: schedule && open.length ? finishDateOf(asOf, schedule.unconstrained.duration, calendar) : predictedFinish,
    riskLevel: 'unknown',
    riskReason: '',
    variance: scheduleVariance(tasks),
    velocity,
    tasks,
    criticalPath,
    milestones,
    rootCauses: [],
    risks: [],
    dataIssues,
    dependencies: snapshot.dependencies.filter((d) => byId.has(d.from) && byId.has(d.to)),
  };
  const bufferDays = signedDelay === null ? null : -signedDelay;
  const classified: ProjectForecast = { ...base, ...classifyRisk(base, snapshot, bufferDays) };
  classified.rootCauses = findRootCauses(classified, snapshot);
  classified.risks = collectRisks(classified, snapshot);
  return classified;
}

/** Working days added to the project finish when one task takes `extraDays` longer. */
export function cascadeOf(snapshot: ProjectSnapshot, forecast: ProjectForecast, taskId: string, extraDays: number) {
  const target = forecast.tasks.find((t) => t.task.taskId === taskId);
  if (!target || forecast.predictedFinish === null || target.task.status === 'done') return null;
  const perDay = target.durationDays > 0 ? target.remainingHours / target.durationDays : DEFAULT_HOURS_PER_DAY;
  const slipped = forecastProject({
    ...snapshot,
    contributions: snapshot.contributions.filter((c) => c.jiraIssueKey !== target.task.key),
    tasks: snapshot.tasks.map((t) =>
      t.taskId === taskId
        ? { ...t, remainingHours: target.remainingHours + extraDays * perDay, progressPercent: target.progressPercent }
        : t,
    ),
  });
  const moved = slipped.tasks.flatMap((after) => {
    const before = forecast.tasks.find((t) => t.task.taskId === after.task.taskId)!;
    if (!before.forecastFinish || !after.forecastFinish) return [];
    const days = workingDaysLate(before.forecastFinish, after.forecastFinish, snapshot.calendar);
    return days > 0 ? [{ taskId: after.task.taskId, days }] : [];
  });
  return {
    projectDays: slipped.predictedFinish ? workingDaysLate(forecast.predictedFinish, slipped.predictedFinish, snapshot.calendar) : 0,
    finish: slipped.predictedFinish,
    moved,
  };
}

