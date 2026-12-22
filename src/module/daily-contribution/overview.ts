import type {
  ContributionEvent,
  ContributionSnapshot,
  CrossProjectWork,
  DashboardQuery,
  DataGap,
  FunctionalOutcomeView,
  LeadershipOverview,
  ProjectContributionSummary,
  Pulse,
} from '../../shared/contracts/contribution';
import { formatDisplayDate, isWithinRange } from './dateUtils';
import type { ContributionModel } from './normalize';
import type { WorkItemMapping } from './outcomes';
import { matchesScope } from './scope';
import { toCrossTeamDependency, uniqueBlockers, worstPulse } from './aggregate';

/** Leadership overview metrics, pulse, confirmed facts, and inferred risks. */
export function buildLeadershipOverview(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  outcomes: FunctionalOutcomeView[];
  projects: ProjectContributionSummary[];
  query: DashboardQuery;
  mapping: Map<string, WorkItemMapping>;
  dataGaps: DataGap[];
}): LeadershipOverview {
  const { snapshot, model, events, outcomes, projects, query, mapping, dataGaps } = args;
  const scopedItems = model.items.filter((entry) => matchesScope(entry, query));
  const scopedKeys = new Set(scopedItems.map((entry) => entry.item.key));
  const rangeEvents = events.filter((event) =>
    isWithinRange(event.timestamp, query.startDate, query.endDate),
  );
  const completedKeys = new Set(
    rangeEvents
      .filter((event) => event.type === 'work_completed' && scopedKeys.has(event.workItemKey))
      .map((event) => event.workItemKey),
  );
  const realOutcomes = outcomes.filter((outcome) => !outcome.isUnmapped);
  const outcomesAdvanced = realOutcomes.filter((outcome) =>
    outcome.eventsInPeriod.some((event) => scopedKeys.has(event.workItemKey)),
  ).length;

  const scopedBlockers = uniqueBlockers(scopedItems);
  const openItems = scopedItems.filter((entry) => entry.stateAsOf !== 'completed');
  const inProgressWork = scopedItems.filter((entry) => entry.stateAsOf === 'in_progress').length;
  const blockedWork = scopedItems.filter((entry) => entry.stateAsOf === 'blocked').length;
  const pendingOnly = scopedItems.filter((entry) => entry.stateAsOf === 'pending').length;
  const crossTeamDependencies = scopedBlockers
    .filter((blocker) => blocker.crossTeam)
    .map(toCrossTeamDependency);

  const atRisk = realOutcomes.filter((outcome) => outcome.pulse === 'at_risk');
  const needsAttention = realOutcomes.filter((outcome) => outcome.pulse === 'needs_attention');
  const completeOutcomes = realOutcomes.filter((outcome) => outcome.isComplete);
  const incompleteOutcomes = realOutcomes.filter((outcome) => !outcome.isComplete);
  const pulse: Pulse =
    realOutcomes.length === 0
      ? 'on_track'
      : worstPulse(realOutcomes.map((outcome) => outcome.pulse));

  let pulseExplanation: string;
  if (realOutcomes.length === 0) {
    pulseExplanation = 'No functional outcomes are in the current view for the selected filters and date.';
  } else if (pulse === 'at_risk') {
    const extra =
      needsAttention.length > 0
        ? ` ${needsAttention.map((outcome) => outcome.title).join(', ')} ${needsAttention.length === 1 ? 'needs' : 'need'} attention.`
        : '';
    pulseExplanation = `At risk: ${atRisk.map((outcome) => outcome.title).join(', ')} ${atRisk.length === 1 ? 'is' : 'are'} at risk.${extra} ${scopedBlockers.length} active blocker(s) are recorded on work items in scope.`;
  } else if (pulse === 'needs_attention') {
    pulseExplanation = `Needs attention: ${needsAttention.map((outcome) => outcome.title).join(', ')} ${needsAttention.length === 1 ? 'needs' : 'need'} attention. ${scopedBlockers.length} active blocker(s) are recorded on work items in scope.`;
  } else if (incompleteOutcomes.length === 0) {
    pulseExplanation = `On track: all ${realOutcomes.length} functional outcome(s) in view are complete.`;
  } else {
    pulseExplanation = `On track: no outcome in view is at risk. ${incompleteOutcomes.length} of ${realOutcomes.length} outcome(s) remain incomplete with no active blockers or near-term cross-team dependencies in the current view.`;
  }

  const unmappedWorkItemCount = scopedItems.filter(
    (entry) => !mapping.get(entry.item.key)?.outcomeId,
  ).length;

  const confirmedFacts: string[] = [
    `${completedKeys.size} work item(s) completed during ${formatDisplayDate(query.startDate)} – ${formatDisplayDate(query.endDate)}.`,
    `${outcomesAdvanced} functional outcome(s) advanced during the period.`,
    `${scopedBlockers.length} active blocker(s) on work items in scope${scopedBlockers.length > 0 ? ` (${scopedBlockers.map((blocker) => blocker.workItemKey).join(', ')})` : ''}.`,
    `${openItems.length} work item(s) remain open in scope: ${inProgressWork} in progress, ${blockedWork} blocked, ${pendingOnly} pending.`,
  ];
  if (realOutcomes.length > 0) {
    confirmedFacts.push(
      `${completeOutcomes.length} of ${realOutcomes.length} functional outcome(s) in view ${completeOutcomes.length === 1 ? 'is' : 'are'} complete.`,
    );
  }
  if (incompleteOutcomes.length > 0) {
    confirmedFacts.push(
      `${incompleteOutcomes.length} functional outcome(s) are not complete: ${incompleteOutcomes.map((outcome) => outcome.title).join(', ')}.`,
    );
  }
  if (unmappedWorkItemCount > 0) {
    confirmedFacts.push(
      `${unmappedWorkItemCount} work item(s) in scope are unmapped to a functional outcome.`,
    );
  }

  const inferredRisks = [...new Set(realOutcomes.flatMap((outcome) => outcome.inferredRisks))];

  return {
    period: { startDate: query.startDate, endDate: query.endDate },
    totalCompleted: completedKeys.size,
    outcomesAdvanced,
    activeBlockers: scopedBlockers.length,
    pendingWork: openItems.length,
    inProgressWork,
    blockedWork,
    projectsNeedingAttention: projects
      .filter((project) => project.pulse !== 'on_track')
      .sort((a, b) => {
        const severity: Record<Pulse, number> = { on_track: 0, needs_attention: 1, at_risk: 2 };
        return severity[b.pulse] - severity[a.pulse] || a.project.name.localeCompare(b.project.name);
      }),
    crossTeamDependencies,
    crossProjectWork: buildCrossProjectWork(scopedItems, model),
    pulse,
    pulseExplanation,
    confirmedFacts,
    inferredRisks,
    unmappedWorkItemCount,
    dataGaps,
    isDemoData: snapshot.isDemoData,
    dataSourceLabel: snapshot.isDemoData ? 'Demo Data' : 'Live Jira',
  };
}

/** Shared attention across projects, supported only by open assignments. */
export function buildCrossProjectWork(
  scopedItems: ContributionModel['items'],
  model: ContributionModel,
): CrossProjectWork[] {
  const byEmployee = new Map<string, ContributionModel['items']>();
  for (const entry of scopedItems) {
    if (!entry.item.assigneeId || entry.stateAsOf === 'completed') continue;
    const list = byEmployee.get(entry.item.assigneeId) ?? [];
    list.push(entry);
    byEmployee.set(entry.item.assigneeId, list);
  }
  const result: CrossProjectWork[] = [];
  for (const [employeeId, items] of byEmployee) {
    const employee = model.employeesById.get(employeeId);
    if (!employee) continue;
    const projectMap = new Map<string, string[]>();
    for (const entry of items) {
      const list = projectMap.get(entry.item.projectKey) ?? [];
      list.push(entry.item.key);
      projectMap.set(entry.item.projectKey, list);
    }
    if (projectMap.size < 2) continue;
    result.push({
      employeeId,
      employeeName: employee.name,
      team: employee.team,
      projects: [...projectMap.entries()].map(([projectKey, openItemKeys]) => ({
        projectKey,
        projectName: model.projectsByKey.get(projectKey)?.name ?? projectKey,
        openItemKeys,
      })),
      openItemKeys: items.map((entry) => entry.item.key),
    });
  }
  return result.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
}

