import type { ProjectForecast, Risk, RootCause, TaskForecast } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import type { RiskLevel, SourceRef } from '../types/shared';
import { workingDaysLate } from './calendar';
import { buildGraph, downstreamOf } from './dependencyGraph';
import { latestContribution } from './effort';
import { formatDate, workingDays } from './format';

/** More working days late than this is "critical". A policy choice, not a measurement. */
export const CRITICAL_DELAY_DAYS = 5;
/** This much buffer or less is "medium" even when the forecast is on time. */
export const THIN_BUFFER_DAYS = 1;

export function classifyRisk(
  forecast: ProjectForecast,
  snapshot: ProjectSnapshot,
  bufferDays: number | null,
): { riskLevel: RiskLevel; riskReason: string } {
  if (forecast.status === 'insufficient_data' || forecast.delayDays === null) {
    const blocking = forecast.dataIssues.find((i) => i.severity === 'blocking');
    return { riskLevel: 'unknown', riskReason: blocking?.message ?? 'There is not enough data to forecast.' };
  }
  const { delayDays } = forecast;
  if (delayDays > CRITICAL_DELAY_DAYS) {
    return { riskLevel: 'critical', riskReason: `Forecast is ${workingDays(delayDays)} late, over the ${CRITICAL_DELAY_DAYS}-day limit for critical.` };
  }
  if (delayDays > 0) return { riskLevel: 'high', riskReason: `Forecast is ${workingDays(delayDays)} after the approved deadline.` };

  const open = forecast.tasks.filter((t) => t.task.status !== 'done');
  if (open.length === 0) return { riskLevel: 'low', riskReason: 'All tasks are complete.' };
  const undated = snapshot.blockers.some((b) => !b.resolved && !b.expectedResolution && open.some((t) => t.task.taskId === b.taskId && t.isCritical));
  if (undated) return { riskLevel: 'medium', riskReason: 'On time, but a critical task has a blocker with no resolution date.' };
  if ((bufferDays ?? 0) <= THIN_BUFFER_DAYS) {
    return { riskLevel: 'medium', riskReason: `On time, but with only ${workingDays(Math.max(0, bufferDays ?? 0))} of buffer.` };
  }
  return { riskLevel: 'low', riskReason: `On time with ${workingDays(bufferDays!)} of buffer.` };
}

function evidenceFor(t: TaskForecast, snapshot: ProjectSnapshot): SourceRef[] {
  const update = latestContribution(snapshot, t.task);
  const refs = [t.task.source];
  if (update) {
    const person = snapshot.people.find((p) => p.personId === update.employeeId)?.name ?? 'Unknown';
    refs.push({
      evidenceId: update.contributionId,
      source: 'jira',
      sourceId: t.task.key,
      title: `Daily update from ${person}, ${formatDate(update.date)}`,
      url: update.evidenceReferences.find((ref) => /^https?:\/\//.test(ref)) ?? t.task.source.url,
      recordedAt: `${update.date}T00:00:00.000Z`,
    });
  }
  return refs;
}

/** Finds the tasks that first introduced lateness into the chain that sets the finish date. */
export function findRootCauses(forecast: ProjectForecast, snapshot: ProjectSnapshot): RootCause[] {
  const byId = new Map(forecast.tasks.map((t) => [t.task.taskId, t]));
  const graph = buildGraph([...byId.keys()], forecast.dependencies);

  // Finished work can still be the origin, so follow late prerequisites back too.
  const candidates = new Set(forecast.criticalPath);
  for (const id of candidates) {
    const latest = graph.predecessors.get(id)!
      .map((before) => byId.get(before)!)
      .filter((t) => t.task.status === 'done' && (t.varianceDays ?? 0) > 0)
      .sort((a, b) => b.varianceDays! - a.varianceDays!)[0];
    if (latest) candidates.add(latest.task.taskId);
  }

  return [...candidates]
    .map((id) => byId.get(id)!)
    .filter((t) => t.ownSlipDays > 0)
    .sort((a, b) => b.ownSlipDays - a.ownSlipDays)
    .map((t): RootCause => {
      const { task, waitsFor } = t;
      const blocker = snapshot.blockers.find((b) => b.taskId === task.taskId && !b.resolved);
      const slip = workingDays(t.ownSlipDays);
      const downstreamTaskIds = downstreamOf(graph, task.taskId).filter((id) => byId.get(id)!.task.status !== 'done');
      const holds = downstreamTaskIds.length ? ` It holds up ${downstreamTaskIds.map((id) => byId.get(id)!.task.key).join(', ')}.` : '';
      const sources = evidenceFor(t, snapshot);
      const cause = (kind: RootCause['kind'], text: string, extra: SourceRef[] = []): RootCause => ({
        causeId: `${kind}:${task.taskId}`,
        kind,
        taskId: task.taskId,
        slipDays: t.ownSlipDays,
        summary: text + holds,
        downstreamTaskIds,
        sources: [...extra, ...sources],
      });

      if (task.status === 'done') return cause('behind_plan', `${task.key} finished ${slip} after its planned date.`);
      if (blocker) return cause('blocker', `${task.key} is blocked: ${blocker.description} This adds ${slip}.`, [blocker.source]);
      if (waitsFor?.kind === 'person') {
        const other = byId.get(waitsFor.id)!.task;
        const person = snapshot.people.find((p) => task.assigneeIds.includes(p.personId) && other.assigneeIds.includes(p.personId));
        return cause('capacity', `${task.key} waits because ${person?.name ?? 'its owner'} must finish ${other.key} first. Doing them one after the other adds ${slip}.`, [other.source]);
      }
      if (task.status === 'in_progress') {
        const expected = t.plannedPercent === null ? '' : ` against ${Math.round(t.plannedPercent)}% planned`;
        return cause('behind_plan', `${task.key} is ${Math.round(t.progressPercent)}% complete${expected} and will finish ${slip} late.`);
      }
      return cause('late_start', `${task.key} has not started as planned and will finish ${slip} late.`);
    });
}

const LEVEL_ORDER = { critical: 0, high: 1, medium: 2, low: 3 } as const;

export function collectRisks(forecast: ProjectForecast, snapshot: ProjectSnapshot): Risk[] {
  const risks: Risk[] = [];
  const milestonesOf = (taskId: string) => forecast.milestones.filter((m) => m.taskIds.includes(taskId)).map((m) => m.milestoneId);
  const open = forecast.tasks.filter((t) => t.task.status !== 'done');

  if (forecast.delayDays) {
    risks.push({
      riskId: 'project-late',
      level: forecast.delayDays > CRITICAL_DELAY_DAYS ? 'critical' : 'high',
      title: `${snapshot.name} is forecast to finish late`,
      detail: `Committed for ${formatDate(forecast.approvedDeadline)}, forecast ${formatDate(forecast.predictedFinish)}: ${workingDays(forecast.delayDays)} late.`,
      taskId: null,
      ownerIds: [snapshot.managerId],
      milestoneIds: [],
      sources: forecast.tasks.filter((t) => t.isCritical).map((t) => t.task.source),
    });
  }

  for (const m of forecast.milestones) {
    if (!m.delayDays) continue;
    risks.push({
      riskId: `milestone:${m.milestoneId}`,
      level: m.delayDays > CRITICAL_DELAY_DAYS ? 'critical' : 'high',
      title: `${m.name} is forecast to be late`,
      detail: `Committed for ${formatDate(m.committedDate)}, forecast ${formatDate(m.forecastDate)}: ${workingDays(m.delayDays)} late.`,
      taskId: null,
      ownerIds: [snapshot.managerId],
      milestoneIds: [m.milestoneId],
      sources: forecast.tasks.filter((t) => m.taskIds.includes(t.task.taskId) && t.isCritical).map((t) => t.task.source),
    });
  }

  for (const t of open) {
    const { task } = t;
    const about = { taskId: task.taskId, ownerIds: task.assigneeIds, milestoneIds: milestonesOf(task.taskId) };
    for (const b of snapshot.blockers.filter((item) => item.taskId === task.taskId && !item.resolved)) {
      risks.push({
        ...about,
        riskId: `blocker:${b.blockerId}`,
        level: t.isCritical ? 'high' : 'medium',
        title: `${task.key} is blocked`,
        detail: `${b.description} ${b.expectedResolution ? `Expected to clear on ${formatDate(b.expectedResolution)}.` : 'No resolution date.'} Owner: ${b.ownerName}.`,
        sources: [b.source, task.source],
      });
    }
    if (t.ownSlipDays > 0 && t.varianceDays) {
      const level = t.isCritical && forecast.delayDays ? 'high' : t.slackDays <= 2 ? 'medium' : 'low';
      risks.push({
        ...about,
        riskId: `slip:${task.taskId}`,
        level,
        title: `${task.key} is running late`,
        detail: `Forecast finish is ${workingDays(t.varianceDays)} after plan. ${t.isCritical ? 'It has no slack, so it moves the delivery date.' : `It has ${workingDays(Number(t.slackDays.toFixed(1)))} of slack left.`}`,
        sources: evidenceFor(t, snapshot),
      });
    }
    for (const c of snapshot.commitments) {
      if (c.jiraIssueKey !== task.key || c.confirmationStatus !== 'confirmed' || c.status !== 'open' || !c.dueDate || !t.forecastFinish) continue;
      const lateDays = workingDaysLate(c.dueDate, t.forecastFinish, snapshot.calendar);
      if (lateDays <= 0) continue;
      risks.push({
        ...about,
        riskId: `commitment:${c.commitmentId}`,
        level: t.isCritical ? 'high' : 'medium',
        title: `Meeting commitment on ${task.key} will be missed`,
        detail: `"${c.title}" was promised for ${formatDate(c.dueDate)}. Forecast finish is ${formatDate(t.forecastFinish)}, ${workingDays(lateDays)} later. Source: ${c.sourceReference}.`,
        sources: [task.source],
      });
    }
  }

  if (forecast.proposedDeadline) {
    const record = snapshot.deadlines.filter((d) => !d.approved && d.date === forecast.proposedDeadline).at(-1)!;
    risks.push({
      riskId: 'proposed-deadline',
      level: 'medium',
      title: 'A new deadline is waiting for approval',
      detail: `${formatDate(record.date)} was proposed: ${record.reason} Delay is still measured against ${formatDate(forecast.approvedDeadline)}.`,
      taskId: null,
      ownerIds: [snapshot.managerId],
      milestoneIds: [],
      sources: [record.source],
    });
  }
  return risks.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
}
