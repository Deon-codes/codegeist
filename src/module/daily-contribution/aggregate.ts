import type {
  ContributionEvent,
  ContributionSnapshot,
  CrossTeamDependency,
  DashboardQuery,
  Employee,
  EmployeeBlockedTask,
  EmployeeContributionSummary,
  EmployeeOutcomeContribution,
  EmployeePendingResponsibility,
  FunctionalOutcomeView,
  IdentifiedBlocker,
  NormalizedWorkItem,
  Project,
  ProjectContributionSummary,
  Pulse,
  TeamContributionSummary,
  TeamOutcomeRef,
} from '../../shared/contracts/contribution';
import { formatDisplayDate, isWithinRange } from './dateUtils';
import { dedupeEvidence, type ContributionModel } from './normalize';
import { matchesScope, teamOf } from './scope';

export function toCrossTeamDependency(blocker: IdentifiedBlocker): CrossTeamDependency {
  return {
    workItemKey: blocker.workItemKey,
    title: blocker.title,
    projectKey: blocker.projectKey,
    team: blocker.team,
    waitingOnTeam: blocker.waitingOnTeam,
    waitingOnKeys: blocker.waitingOnKeys,
    reason: blocker.reason,
    reasonSource: blocker.reasonSource,
    blockedSince: blocker.blockedSince,
    crossTeam: blocker.crossTeam,
    evidence: blocker.evidence,
  };
}

export function uniqueBlockers(entries: NormalizedWorkItem[]): IdentifiedBlocker[] {
  return [
    ...new Map(
      entries
        .filter((entry) => entry.blocker)
        .map((entry) => [entry.item.key, entry.blocker!]),
    ).values(),
  ];
}

/** Employee contribution summaries. Sorted by name, never by output count. */
export function buildEmployeeSummaries(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  outcomes: FunctionalOutcomeView[];
  query: DashboardQuery;
}): EmployeeContributionSummary[] {
  const { snapshot, model, events, outcomes, query } = args;
  const scopedItems = model.items.filter((entry) => matchesScope(entry, query));
  const employeeIds = new Set(
    scopedItems
      .map((entry) => entry.item.assigneeId)
      .filter((id): id is string => Boolean(id)),
  );
  return snapshot.employees
    .filter((employee) => employeeIds.has(employee.id))
    .map((employee) =>
      buildEmployeeSummary(
        employee,
        scopedItems.filter((entry) => entry.item.assigneeId === employee.id),
        events,
        outcomes,
        query,
      ),
    )
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name));
}

function buildEmployeeSummary(
  employee: Employee,
  myItems: NormalizedWorkItem[],
  events: ContributionEvent[],
  outcomes: FunctionalOutcomeView[],
  query: DashboardQuery,
): EmployeeContributionSummary {
  const myKeys = new Set(myItems.map((entry) => entry.item.key));
  const myEventsInRange = events.filter(
    (event) =>
      myKeys.has(event.workItemKey) &&
      event.employeeId === employee.id &&
      isWithinRange(event.timestamp, query.startDate, query.endDate),
  );

  const completed = myEventsInRange
    .filter((event) => event.type === 'work_completed')
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.id.localeCompare(b.id));
  const progress = myEventsInRange
    .filter(
      (event) =>
        (event.type === 'work_started' || event.type === 'progress_recorded') &&
        event.workItemStateAtEnd !== 'completed',
    )
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp) || a.id.localeCompare(b.id));

  const blockedTasks: EmployeeBlockedTask[] = myItems
    .filter((entry) => entry.stateAsOf === 'blocked' && entry.blocker)
    .map((entry) => ({
      workItemKey: entry.item.key,
      title: entry.item.title,
      projectKey: entry.item.projectKey,
      reason: entry.blocker!.reason,
      reasonSource: entry.blocker!.reasonSource,
      waitingOnTeam: entry.blocker!.waitingOnTeam,
      waitingOnKeys: entry.blocker!.waitingOnKeys,
      blockedSince: entry.blocker!.blockedSince,
      evidence: entry.evidence,
    }));

  const delayedTasks = myItems
    .filter((entry) => entry.isDelayed && entry.stateAsOf !== 'blocked' && entry.item.dueDate)
    .map((entry) => ({
      workItemKey: entry.item.key,
      title: entry.item.title,
      projectKey: entry.item.projectKey,
      dueDate: entry.item.dueDate!,
      status: entry.statusAsOf,
      evidence: entry.evidence,
    }));

  const contributedEvents = [...completed, ...progress];
  const contributedOutcomeIds = new Set(
    contributedEvents
      .map((event) => event.outcomeId)
      .filter((id): id is string => Boolean(id)),
  );
  const contributions: EmployeeOutcomeContribution[] = outcomes
    .filter((outcome) => !outcome.isUnmapped && contributedOutcomeIds.has(outcome.id))
    .map((outcome) => {
      const outcomeKeys = new Set(outcome.workItems.map((item) => item.key));
      const myOutcomeItems = myItems.filter((entry) => outcomeKeys.has(entry.item.key));
      const roles: EmployeeOutcomeContribution['roles'] = [];
      if (completed.some((event) => outcomeKeys.has(event.workItemKey))) roles.push('completed');
      if (progress.some((event) => outcomeKeys.has(event.workItemKey))) roles.push('progress');
      if (myOutcomeItems.some((entry) => entry.stateAsOf === 'blocked')) roles.push('blocked');
      if (myOutcomeItems.some((entry) => entry.stateAsOf !== 'completed')) roles.push('pending');
      return {
        outcomeId: outcome.id,
        title: outcome.title,
        projectKey: outcome.projectKey,
        roles,
        workItemKeys: myOutcomeItems.map((entry) => entry.item.key),
      };
    });

  const pendingResponsibilities: EmployeePendingResponsibility[] = myItems
    .filter((entry) => entry.stateAsOf !== 'completed')
    .sort(
      (a, b) =>
        (a.item.dueDate ?? '9999-12-31').localeCompare(b.item.dueDate ?? '9999-12-31') ||
        a.item.key.localeCompare(b.item.key),
    )
    .map((entry) => {
      const hasProgressInPeriod = progress.some(
        (event) => event.workItemKey === entry.item.key,
      );
      let note: string;
      if (entry.stateAsOf === 'blocked') {
        note = `Blocked: ${entry.blocker?.reason ?? 'reason not recorded'}`;
      } else if (entry.stateAsOf === 'in_progress') {
        note = hasProgressInPeriod
          ? 'Recorded progress in this period.'
          : 'In progress with no recorded progress in this period.';
      } else {
        note = 'Not started; no completion or progress records in this period.';
      }
      return {
        workItemKey: entry.item.key,
        title: entry.item.title,
        projectKey: entry.item.projectKey,
        state: entry.stateAsOf,
        status: entry.statusAsOf,
        dueDate: entry.item.dueDate,
        evidence: entry.evidence,
        note,
      };
    });

  const hasRecordedActivity = completed.length > 0 || progress.length > 0;
  const evidenceCount = dedupeEvidence([
    ...completed.flatMap((event) => [event.evidence, ...event.relatedEvidence]),
    ...progress.map((event) => event.evidence),
    ...blockedTasks.flatMap((task) => task.evidence),
    ...delayedTasks.flatMap((task) => task.evidence),
    ...pendingResponsibilities.flatMap((task) => task.evidence),
  ]).length;

  return {
    employee,
    completed,
    progress,
    blockedTasks,
    delayedTasks,
    outcomes: contributions,
    pendingResponsibilities,
    evidenceCount,
    hasRecordedActivity,
    note: hasRecordedActivity
      ? undefined
      : 'No completed work or recorded progress in the selected period. Assignment alone is not treated as progress.',
  };
}

const pulseSeverity: Record<Pulse, number> = { on_track: 0, needs_attention: 1, at_risk: 2 };

export function worstPulse(pulses: Pulse[]): Pulse {
  return pulses.reduce<Pulse>(
    (worst, pulse) => (pulseSeverity[pulse] > pulseSeverity[worst] ? pulse : worst),
    'on_track',
  );
}

/** Project-level comparison summaries. Uses counts, never performance scores. */
export function buildProjectSummaries(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  outcomes: FunctionalOutcomeView[];
  query: DashboardQuery;
}): ProjectContributionSummary[] {
  const { snapshot, model, events, outcomes, query } = args;
  const scopedItems = model.items.filter((entry) => matchesScope(entry, query));
  const order = new Map(snapshot.projects.map((project, index) => [project.key, index]));
  const projectMap = new Map<string, Project>(snapshot.projects.map((project) => [project.key, project]));
  for (const entry of scopedItems) {
    if (!projectMap.has(entry.item.projectKey)) {
      projectMap.set(entry.item.projectKey, {
        key: entry.item.projectKey,
        name: entry.item.projectKey,
      });
    }
  }
  const projectKeys = [...new Set(scopedItems.map((entry) => entry.item.projectKey))];
  return projectKeys
    .map((key) => projectMap.get(key)!)
    .sort(
      (a, b) =>
        (order.get(a.key) ?? 999) - (order.get(b.key) ?? 999) || a.name.localeCompare(b.name),
    )
    .map((project) =>
      buildProjectSummary(
        project,
        scopedItems.filter((entry) => entry.item.projectKey === project.key),
        events,
        outcomes.filter((outcome) => outcome.projectKey === project.key),
        query,
        model.endDate,
      ),
    );
}

function buildProjectSummary(
  project: Project,
  projectItems: NormalizedWorkItem[],
  events: ContributionEvent[],
  projectOutcomes: FunctionalOutcomeView[],
  query: DashboardQuery,
  endDate: string,
): ProjectContributionSummary {
  const keys = new Set(projectItems.map((entry) => entry.item.key));
  const completedKeys = new Set(
    events
      .filter(
        (event) =>
          event.type === 'work_completed' &&
          keys.has(event.workItemKey) &&
          isWithinRange(event.timestamp, query.startDate, query.endDate),
      )
      .map((event) => event.workItemKey),
  );
  const realOutcomes = projectOutcomes.filter((outcome) => !outcome.isUnmapped);
  const completeOutcomes = realOutcomes.filter((outcome) => outcome.isComplete);
  const incompleteOutcomes = realOutcomes.filter((outcome) => !outcome.isComplete);
  const outcomesAdvanced = realOutcomes.filter((outcome) =>
    outcome.eventsInPeriod.some((event) => keys.has(event.workItemKey)),
  ).length;

  const blockedDependencies = uniqueBlockers(projectItems).map(toCrossTeamDependency);
  const teamOrder = new Map<string, number>();
  const teamsIncomplete = [
    ...new Set(incompleteOutcomes.flatMap((outcome) => outcome.teamsWithIncompleteWork)),
  ].sort(
    (a, b) => (teamOrder.get(a) ?? 999) - (teamOrder.get(b) ?? 999) || a.localeCompare(b),
  );

  const pulse: Pulse =
    realOutcomes.length > 0
      ? worstPulse(realOutcomes.map((outcome) => outcome.pulse))
      : blockedDependencies.length > 0
        ? 'needs_attention'
        : 'on_track';

  let pulseExplanation: string;
  if (realOutcomes.length === 0) {
    pulseExplanation =
      'No functional outcome is mapped for this project in the current view. The pulse is based on open work and recorded blockers.';
  } else if (pulse === 'at_risk') {
    const atRisk = realOutcomes.filter((outcome) => outcome.pulse === 'at_risk');
    pulseExplanation = `At risk: ${atRisk.map((outcome) => `${outcome.title} (${outcome.pulseExplanation})`).join(' ')}`;
  } else if (pulse === 'needs_attention') {
    const needs = realOutcomes.filter((outcome) => outcome.pulse === 'needs_attention');
    pulseExplanation = `Needs attention: ${needs.map((outcome) => `${outcome.title} (${outcome.pulseExplanation})`).join(' ')}`;
  } else if (incompleteOutcomes.length === 0) {
    pulseExplanation = `On track: all ${realOutcomes.length} functional outcome(s) in view are complete.`;
  } else {
    pulseExplanation = `On track: no outcome in view has an active blocker or near-term cross-team dependency; ${incompleteOutcomes.length} outcome(s) remain in progress.`;
  }

  const facts: string[] = [
    `${completedKeys.size} work item(s) completed in the selected period; ${projectItems.filter((entry) => entry.stateAsOf !== 'completed').length} of ${projectItems.length} work items remain open as of ${formatDisplayDate(endDate)}.`,
  ];
  if (realOutcomes.length > 0) {
    facts.push(
      `${completeOutcomes.length} of ${realOutcomes.length} functional outcomes are complete; ${outcomesAdvanced} advanced in the period.`,
    );
  }
  if (blockedDependencies.length > 0) {
    facts.push(
      `Active blockers on project work items: ${blockedDependencies.map((blocker) => blocker.workItemKey).join(', ')}.`,
    );
  }
  if (teamsIncomplete.length > 0) {
    facts.push(`Teams with open work in incomplete outcomes: ${teamsIncomplete.join(', ')}.`);
  }

  const inferredRisks = [
    ...new Set(realOutcomes.flatMap((outcome) => outcome.inferredRisks)),
  ];

  return {
    project,
    totalWorkItems: projectItems.length,
    completedInPeriod: completedKeys.size,
    openWorkItems: projectItems.filter((entry) => entry.stateAsOf !== 'completed').length,
    inProgressWork: projectItems.filter((entry) => entry.stateAsOf === 'in_progress').length,
    pendingWork: projectItems.filter((entry) => entry.stateAsOf === 'pending').length,
    blockedWork: projectItems.filter((entry) => entry.stateAsOf === 'blocked').length,
    outcomesAdvanced,
    completedOutcomes: completeOutcomes.length,
    incompleteOutcomes: incompleteOutcomes.length,
    outcomeSummaries: projectOutcomes.map((outcome) => ({
      id: outcome.id,
      title: outcome.title,
      projectKey: outcome.projectKey,
      isComplete: outcome.isComplete,
      pulse: outcome.pulse,
      isUnmapped: outcome.isUnmapped,
      total: outcome.progress.total,
      completed: outcome.progress.completed,
      open: outcome.progress.total - outcome.progress.completed,
      blocked: outcome.progress.blocked,
    })),
    blockedDependencies,
    teamsInvolvedInIncompleteOutcomes: teamsIncomplete,
    pulse,
    pulseExplanation,
    facts,
    inferredRisks,
  };
}

/** Team/department comparison summaries. No ranking or productivity score. */
export function buildTeamSummaries(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  outcomes: FunctionalOutcomeView[];
  query: DashboardQuery;
}): TeamContributionSummary[] {
  const { snapshot, model, events, outcomes, query } = args;
  const scopedItems = model.items.filter((entry) => matchesScope(entry, query));
  const teamOrder = new Map(snapshot.teams.map((team, index) => [team.name, index]));
  const departmentByTeam = new Map(snapshot.teams.map((team) => [team.name, team.department]));
  const names = [...new Set(scopedItems.map((entry) => teamOf(entry) ?? 'Unassigned'))].sort(
    (a, b) => (teamOrder.get(a) ?? 999) - (teamOrder.get(b) ?? 999) || a.localeCompare(b),
  );

  return names.map((team) => {
    const teamItems = scopedItems.filter((entry) => (teamOf(entry) ?? 'Unassigned') === team);
    const keys = new Set(teamItems.map((entry) => entry.item.key));
    const teamEvents = events.filter(
      (event) =>
        keys.has(event.workItemKey) &&
        isWithinRange(event.timestamp, query.startDate, query.endDate),
    );
    const completedKeys = new Set(
      teamEvents.filter((event) => event.type === 'work_completed').map((event) => event.workItemKey),
    );
    const realOutcomes = outcomes.filter((outcome) => !outcome.isUnmapped);
    const teamOutcomeViews = realOutcomes.filter((outcome) =>
      outcome.workItems.some((item) => keys.has(item.key)),
    );

    const outcomeRefs: TeamOutcomeRef[] = teamOutcomeViews.map((outcome) => {
      const outcomeKeys = new Set(outcome.workItems.map((item) => item.key));
      const memberItems = teamItems.filter((entry) => outcomeKeys.has(entry.item.key));
      const states = new Set(memberItems.map((entry) => entry.stateAsOf));
      const roles: TeamOutcomeRef['roles'] = [];
      if (states.has('completed')) roles.push('completed');
      if (states.has('in_progress')) roles.push('progress');
      if (states.has('blocked')) roles.push('blocked');
      if (states.has('pending')) roles.push('pending');
      return {
        outcomeId: outcome.id,
        title: outcome.title,
        projectKey: outcome.projectKey,
        roles,
        workItemKeys: memberItems.map((entry) => entry.item.key),
      };
    });

    const outcomesAdvanced = teamOutcomeViews.filter((outcome) =>
      outcome.eventsInPeriod.some((event) => keys.has(event.workItemKey)),
    ).length;

    const incompleteOutcomesWithOpenWork = teamOutcomeViews
      .filter((outcome) => !outcome.isComplete)
      .map((outcome) => {
        const outcomeKeys = new Set(outcome.workItems.map((item) => item.key));
        const openItemKeys = teamItems
          .filter((entry) => outcomeKeys.has(entry.item.key) && entry.stateAsOf !== 'completed')
          .map((entry) => entry.item.key);
        return { outcomeId: outcome.id, title: outcome.title, openItemKeys };
      })
      .filter((ref) => ref.openItemKeys.length > 0);

    const blockedWork = teamItems.filter((entry) => entry.stateAsOf === 'blocked').length;
    const openItemKeys = new Set(
      teamItems.filter((entry) => entry.stateAsOf !== 'completed').map((entry) => entry.item.key),
    );
    const riskyOutcomes = teamOutcomeViews.filter(
      (outcome) =>
        outcome.pulse !== 'on_track' &&
        outcome.workItems.some((item) => openItemKeys.has(item.key)),
    );
    const pulse: Pulse =
      riskyOutcomes.length > 0
        ? worstPulse(riskyOutcomes.map((outcome) => outcome.pulse))
        : blockedWork > 0
          ? 'needs_attention'
          : 'on_track';
    const pulseExplanation =
      riskyOutcomes.length > 0
        ? `${pulse === 'at_risk' ? 'At risk' : 'Needs attention'}: open work belongs to ${riskyOutcomes
            .map((outcome) => `${outcome.title} (${outcome.pulse})`)
            .join(', ')}.`
        : blockedWork > 0
          ? `Needs attention: ${blockedWork} blocked work item(s) are assigned to this team.`
          : 'On track: no blocked open work or at-risk outcome involvement in the current view.';

    return {
      team,
      department: departmentByTeam.get(team) ?? 'Unspecified',
      totalWorkItems: teamItems.length,
      completedInPeriod: completedKeys.size,
      openWorkItems: teamItems.filter((entry) => entry.stateAsOf !== 'completed').length,
      blockedWork,
      outcomesAdvanced,
      outcomes: outcomeRefs,
      incompleteOutcomesWithOpenWork,
      pulse,
      pulseExplanation,
      workloadNote: `Compare with workload and project complexity in mind: ${teamItems.length} work item(s) in view, ${openItemKeys.size} open. No performance score or ranking is calculated.`,
    };
  });
}

