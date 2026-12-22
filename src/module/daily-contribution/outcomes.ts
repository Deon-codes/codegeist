import type {
  AcceptanceCriterionView,
  ContributionEvent,
  ContributionSnapshot,
  DashboardQuery,
  DataGap,
  FunctionalOutcomeView,
  MappingType,
  NormalizedWorkItem,
  OutcomeDefinition,
  OutcomeWorkItemView,
  Pulse,
} from '../../shared/contracts/contribution';
import {
  buildDefaultSourceUrl,
  dedupeEvidence,
  dedupeGaps,
  type ContributionModel,
} from './normalize';
import { daysBetween, formatDisplayDate, isWithinRange } from './dateUtils';
import { matchesScope, stateLabel, teamOf } from './scope';

export interface WorkItemMapping {
  outcomeId: string | null;
  mapping: MappingType;
}

/**
 * Map work items to functional outcomes using only reliable relationships:
 * 1. Explicit configured mappings (snapshot.outcomeMappings, workItem.outcomeId,
 *    outcome.workItemKeys).
 * 2. Jira epic relationships (workItem.epicKey === outcome.epicKey).
 * 3. Jira parent-child relationships (parentKey matches an outcome epic or a
 *    parent work item that is already mapped).
 * No grouping by title, description, or label keywords.
 */
export function assignWorkItemsToOutcomes(
  snapshot: ContributionSnapshot,
  entries: NormalizedWorkItem[],
): Map<string, WorkItemMapping> {
  const outcomeById = new Map(snapshot.outcomes.map((outcome) => [outcome.id, outcome]));
  const explicit = new Map<string, string>();
  for (const mapping of snapshot.outcomeMappings ?? []) {
    if (outcomeById.has(mapping.outcomeId)) explicit.set(mapping.workItemKey, mapping.outcomeId);
  }
  for (const entry of entries) {
    if (entry.item.outcomeId && outcomeById.has(entry.item.outcomeId)) {
      explicit.set(entry.item.key, entry.item.outcomeId);
    }
  }

  const mapping = new Map<string, WorkItemMapping>();
  const entriesByKey = new Map(entries.map((entry) => [entry.item.key, entry]));

  for (const entry of entries) {
    const item = entry.item;
    const explicitOutcomeId = explicit.get(item.key);
    if (explicitOutcomeId) {
      mapping.set(item.key, { outcomeId: explicitOutcomeId, mapping: 'configured' });
      continue;
    }
    const byWorkItemKeys = snapshot.outcomes.find((outcome) => outcome.workItemKeys?.includes(item.key));
    if (byWorkItemKeys) {
      mapping.set(item.key, { outcomeId: byWorkItemKeys.id, mapping: 'configured' });
      continue;
    }
    if (item.epicKey) {
      const byEpic = snapshot.outcomes.find(
        (outcome) => outcome.epicKey && outcome.epicKey === item.epicKey,
      );
      if (byEpic) {
        mapping.set(item.key, { outcomeId: byEpic.id, mapping: 'epic' });
        continue;
      }
      const byParentEpic = snapshot.outcomes.find(
        (outcome) => outcome.epicKey && outcome.epicKey === item.parentKey,
      );
      if (byParentEpic) {
        mapping.set(item.key, { outcomeId: byParentEpic.id, mapping: 'parent' });
        continue;
      }
    }
  }

  // Parent-child inheritance, limited to parents that are already mapped.
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of entries) {
      if (mapping.has(entry.item.key)) continue;
      const parentKey = entry.item.parentKey;
      if (!parentKey) continue;
      const parentOutcome = mapping.get(parentKey)?.outcomeId;
      if (parentOutcome && outcomeById.has(parentOutcome)) {
        // Only treat the parent as an outcome member if it is an existing work item.
        if (entriesByKey.has(parentKey)) {
          mapping.set(entry.item.key, { outcomeId: parentOutcome, mapping: 'parent' });
          changed = true;
        }
      }
    }
  }

  for (const entry of entries) {
    if (!mapping.has(entry.item.key)) {
      mapping.set(entry.item.key, { outcomeId: null, mapping: 'unmapped' });
    }
  }
  return mapping;
}

export interface OutcomeBuildResult {
  outcomes: FunctionalOutcomeView[];
  mapping: Map<string, WorkItemMapping>;
  dataGaps: DataGap[];
}

export function buildOutcomeViews(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  query: DashboardQuery;
}): OutcomeBuildResult {
  const { snapshot, model, events, query } = args;
  const mapping = assignWorkItemsToOutcomes(snapshot, model.items);

  // Backfill the resolved outcome id on events for downstream consumers.
  for (const event of events) {
    const mapped = mapping.get(event.workItemKey);
    event.outcomeId = mapped?.outcomeId ?? undefined;
  }

  const groups = new Map<string, NormalizedWorkItem[]>();
  const unmappedByProject = new Map<string, NormalizedWorkItem[]>();
  for (const entry of model.items) {
    const mapped = mapping.get(entry.item.key);
    if (mapped?.outcomeId) {
      const list = groups.get(mapped.outcomeId) ?? [];
      list.push(entry);
      groups.set(mapped.outcomeId, list);
    } else {
      const projectKey = entry.item.projectKey;
      const list = unmappedByProject.get(projectKey) ?? [];
      list.push(entry);
      unmappedByProject.set(projectKey, list);
    }
  }

  const projectOrder = new Map(snapshot.projects.map((project, index) => [project.key, index]));
  const dataGaps: DataGap[] = [];
  const outcomes: FunctionalOutcomeView[] = [];

  // Keep the configured outcome order inside each project, and project order
  // from the snapshot, so the most important configured outcome appears first.
  const outcomeDefs = snapshot.outcomes
    .map((outcome, index) => ({ outcome, index }))
    .sort((a, b) => {
      const projectDiff =
        (projectOrder.get(a.outcome.projectKey) ?? 999) -
        (projectOrder.get(b.outcome.projectKey) ?? 999);
      return projectDiff !== 0 ? projectDiff : a.index - b.index;
    })
    .map((entry) => entry.outcome);

  for (const outcome of outcomeDefs) {
    const entries = groups.get(outcome.id) ?? [];
    if (entries.length === 0) continue;
    if (!entries.some((entry) => matchesScope(entry, query))) continue;
    const { view, gaps } = buildOutcomeView({
      snapshot,
      model,
      events,
      query,
      outcome,
      entries,
      mapping,
      context: { outcome },
    });
    outcomes.push(view);
    dataGaps.push(...gaps);
  }

  const unmappedProjects = [...unmappedByProject.keys()].sort(
    (a, b) => (projectOrder.get(a) ?? 999) - (projectOrder.get(b) ?? 999),
  );
  for (const projectKey of unmappedProjects) {
    const entries = unmappedByProject.get(projectKey) ?? [];
    if (!entries.some((entry) => matchesScope(entry, query))) continue;
    const { view, gaps } = buildOutcomeView({
      snapshot,
      model,
      events,
      query,
      outcome: null,
      entries,
      mapping,
      context: { projectKey },
    });
    outcomes.push(view);
    dataGaps.push(...gaps);
  }

  return { outcomes, mapping, dataGaps: dedupeGaps(dataGaps) };
}

interface BuildOutcomeViewArgs {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  query: DashboardQuery;
  outcome: OutcomeDefinition | null;
  entries: NormalizedWorkItem[];
  mapping: Map<string, WorkItemMapping>;
  context: { outcome?: OutcomeDefinition; projectKey?: string };
}

function buildOutcomeView(args: BuildOutcomeViewArgs): {
  view: FunctionalOutcomeView;
  gaps: DataGap[];
} {
  const { snapshot, model, events, query, outcome, entries, mapping, context } = args;
  const isUnmapped = outcome === null;
  const projectKey = outcome?.projectKey ?? context.projectKey ?? entries[0].item.projectKey;
  const projectName = model.projectsByKey.get(projectKey)?.name ?? projectKey;
  const endDate = model.endDate;
  const teamOrder = new Map(snapshot.teams.map((team, index) => [team.name, index]));
  const gaps: DataGap[] = [];

  const workItems: OutcomeWorkItemView[] = [...entries]
    .sort((a, b) => {
      const teamA = teamOrder.get(teamOf(a) ?? '') ?? 999;
      const teamB = teamOrder.get(teamOf(b) ?? '') ?? 999;
      return teamA - teamB || a.item.key.localeCompare(b.item.key);
    })
    .map((entry) => ({
      key: entry.item.key,
      title: entry.item.title,
      projectKey: entry.item.projectKey,
      issueType: entry.item.issueType,
      team: teamOf(entry),
      assigneeName: entry.employee?.name,
      status: entry.statusAsOf,
      state: entry.stateAsOf,
      dueDate: entry.item.dueDate,
      completionAt: entry.completionAt,
      isDelayed: entry.isDelayed,
      blocker: entry.blocker,
      evidence: entry.evidence,
      sourceUrl: entry.item.sourceUrl ?? buildDefaultSourceUrl(snapshot, entry.item.key),
    }));

  const progress = {
    total: workItems.length,
    completed: workItems.filter((item) => item.state === 'completed').length,
    inProgress: workItems.filter((item) => item.state === 'in_progress').length,
    pending: workItems.filter((item) => item.state === 'pending').length,
    blocked: workItems.filter((item) => item.state === 'blocked').length,
  };

  const blockers = [...new Map(
    entries.filter((entry) => entry.blocker).map((entry) => [entry.item.key, entry.blocker!]),
  ).values()];

  const acceptanceCriteria: AcceptanceCriterionView[] = (outcome?.acceptanceCriteria ?? []).map(
    (requirement) => {
      if (!requirement.workItemKey) {
        gaps.push({
          code: 'unverifiable_acceptance_criterion',
          message: `Acceptance criterion "${requirement.label}" in outcome "${outcome?.title ?? ''}" has no linked work item and cannot be verified from the loaded data.`,
          relatedRecords: [outcome?.id ?? ''],
        });
        return {
          id: requirement.id,
          label: requirement.label,
          workItemKey: requirement.workItemKey,
          satisfied: false,
          detail: 'No work item is linked, so this criterion cannot be verified from the available data.',
        };
      }
      const linked = workItems.find((item) => item.key === requirement.workItemKey);
      if (!linked) {
        gaps.push({
          code: 'unverifiable_acceptance_criterion',
          message: `Acceptance criterion "${requirement.label}" links to ${requirement.workItemKey}, which is not present in the loaded data.`,
          relatedRecords: [requirement.workItemKey],
        });
        return {
          id: requirement.id,
          label: requirement.label,
          workItemKey: requirement.workItemKey,
          satisfied: false,
          detail: `Linked work item ${requirement.workItemKey} is not present in the loaded data.`,
        };
      }
      const satisfied = linked.state === 'completed';
      return {
        id: requirement.id,
        label: requirement.label,
        workItemKey: requirement.workItemKey,
        satisfied,
        detail: satisfied
          ? `${requirement.workItemKey} is completed.`
          : `${requirement.workItemKey} is ${stateLabel(linked.state)}.`,
      };
    },
  );

  if (outcome && outcome.acceptanceCriteria.length === 0) {
    gaps.push({
      code: 'missing_acceptance_criteria',
      message: `Outcome "${outcome.title}" has no configured acceptance criteria. Completion is based only on linked work items and blockers.`,
      relatedRecords: [outcome.id],
    });
  }

  if (isUnmapped) {
    gaps.push({
      code: 'unmapped_work_items',
      message: `${entries.length} work item(s) in ${projectName} have no reliable outcome relationship and are shown as unmapped.`,
      relatedRecords: entries.map((entry) => entry.item.key),
    });
  }

  const unmetCriteria = acceptanceCriteria.filter((criterion) => !criterion.satisfied).map(
    (criterion) => criterion.label,
  );
  const isComplete =
    !isUnmapped &&
    workItems.length > 0 &&
    workItems.every((item) => item.state === 'completed') &&
    acceptanceCriteria.every((criterion) => criterion.satisfied) &&
    blockers.length === 0;

  const memberKeys = new Set(entries.map((entry) => entry.item.key));
  const eventsInPeriod = events.filter(
    (event) =>
      memberKeys.has(event.workItemKey) &&
      isWithinRange(event.timestamp, query.startDate, query.endDate),
  );
  const advancedInPeriod = !isUnmapped && eventsInPeriod.some(
    (event) =>
      event.type === 'work_completed' ||
      event.type === 'work_started' ||
      event.type === 'progress_recorded',
  );

  const teamsInvolved = uniqueTeams(workItems.map((item) => item.team), teamOrder);
  const teamsWithIncompleteWork = uniqueTeams(
    workItems.filter((item) => item.state !== 'completed').map((item) => item.team),
    teamOrder,
  );

  const completedAt = isComplete
    ? entries
        .map((entry) => entry.completionAt)
        .filter((value): value is string => Boolean(value))
        .sort()
        .pop()
    : undefined;

  const facts: string[] = [];
  if (isUnmapped) {
    facts.push(
      `${progress.total} work item(s) are not linked to a functional outcome.`,
      `Status as of ${formatDisplayDate(endDate)}: ${progress.completed} completed, ${progress.inProgress} in progress, ${progress.pending} pending, ${progress.blocked} blocked.`,
    );
  } else {
    facts.push(
      `${progress.completed} of ${progress.total} work items are completed as of ${formatDisplayDate(endDate)}.`,
    );
    if (progress.total - progress.completed > 0) {
      facts.push(
        `Open work: ${progress.inProgress} in progress, ${progress.pending} pending, ${progress.blocked} blocked.`,
      );
    }
    if (blockers.length > 0) {
      facts.push(
        `Active blockers: ${blockers
          .map((blocker) => `${blocker.workItemKey}${blocker.team ? ` (${blocker.team})` : ''}`)
          .join(', ')}.`,
      );
    }
    if (acceptanceCriteria.length > 0) {
      const satisfiedCount = acceptanceCriteria.filter((criterion) => criterion.satisfied).length;
      facts.push(
        `${satisfiedCount} of ${acceptanceCriteria.length} acceptance criteria are satisfied.`,
      );
      if (unmetCriteria.length > 0) {
        facts.push(`Unmet acceptance criteria: ${unmetCriteria.join('; ')}.`);
      }
    }
    if (isComplete) {
      facts.push('All linked work items and acceptance criteria are complete.');
    }
  }

  const inferredRisks: string[] = [];
  if (!isUnmapped && !isComplete && outcome?.targetDate) {
    const daysLeft = daysBetween(endDate, outcome.targetDate);
    const crossTeamBlockers = blockers.filter((blocker) => blocker.crossTeam);
    if (crossTeamBlockers.length > 0 && daysLeft <= 7) {
      inferredRisks.push(
        `Release risk (inferred): cross-team blockers (${crossTeamBlockers
          .map((blocker) => blocker.workItemKey)
          .join(', ')}) could delay the ${formatDisplayDate(outcome.targetDate)} target date.`,
      );
    } else if (daysLeft <= 3 && progress.total - progress.completed > 0) {
      inferredRisks.push(
        `Delivery risk (inferred): ${progress.total - progress.completed} work item(s) remain open with ${Math.max(daysLeft, 0)} day(s) until the target date (${formatDisplayDate(outcome.targetDate)}).`,
      );
    }
  }

  const { pulse, explanation: pulseExplanation } = computeOutcomePulse({
    isUnmapped,
    isComplete,
    blockers,
    targetDate: outcome?.targetDate,
    endDate,
    workItems,
    teamsWithIncompleteWork,
    openCount: progress.total - progress.completed,
  });

  const title = outcome?.title ?? 'Unmapped work items';
  const text = buildInterpretationText({
    title,
    isUnmapped,
    isComplete,
    workItems,
    criteria: acceptanceCriteria,
    unmetCriteria,
    openCount: progress.total - progress.completed,
    teamOrder,
    endDate,
  });

  const mappingType: MappingType = isUnmapped
    ? 'unmapped'
    : resolveMappingType(entries, mapping, outcome);
  const mappingSummary = isUnmapped
    ? 'Unmapped: no Jira epic, parent issue, documented link, or configured mapping relates these work items to a functional outcome.'
    : buildMappingSummary(entries, mapping, outcome, mappingType);

  const evidence = dedupeEvidence([
    ...workItems.flatMap((item) => item.evidence),
    ...blockers.flatMap((blocker) => blocker.evidence),
    ...events
      .filter((event) => memberKeys.has(event.workItemKey))
      .flatMap((event) => [event.evidence, ...event.relatedEvidence]),
  ]);

  const view: FunctionalOutcomeView = {
    id: outcome?.id ?? `unmapped:${projectKey}`,
    title,
    description: outcome?.description,
    projectKey,
    projectName,
    epicKey: outcome?.epicKey,
    targetDate: outcome?.targetDate,
    mappingType,
    mappingSummary,
    isUnmapped,
    workItems,
    progress,
    acceptanceCriteria,
    unmetCriteria,
    blockers,
    isComplete,
    pulse,
    pulseExplanation,
    interpretation: { text, facts, inferred: inferredRisks },
    facts,
    inferredRisks,
    evidence,
    eventsInPeriod,
    advancedInPeriod,
    completedAt,
    teamsInvolved,
    teamsWithIncompleteWork,
  };

  return { view, gaps };
}

function uniqueTeams(teams: Array<string | undefined>, order: Map<string, number>): string[] {
  const unique = [...new Set(teams.map((team) => team ?? 'Unassigned'))];
  return unique.sort(
    (a, b) => (order.get(a) ?? 999) - (order.get(b) ?? 999) || a.localeCompare(b),
  );
}

function resolveMappingType(
  entries: NormalizedWorkItem[],
  mapping: Map<string, WorkItemMapping>,
  outcome: OutcomeDefinition,
): MappingType {
  const types = new Set(entries.map((entry) => mapping.get(entry.item.key)?.mapping ?? 'configured'));
  if (types.size === 1) {
    const only = [...types][0];
    if (only === 'epic' || only === 'parent' || only === 'configured') return only;
  }
  if (types.has('configured') || outcome.workItemKeys?.length) return 'configured';
  if (types.has('epic')) return 'epic';
  return 'parent';
}

function buildMappingSummary(
  entries: NormalizedWorkItem[],
  mapping: Map<string, WorkItemMapping>,
  outcome: OutcomeDefinition,
  mappingType: MappingType,
): string {
  const parts: string[] = [];
  const types = new Set(entries.map((entry) => mapping.get(entry.item.key)?.mapping));
  if (types.has('epic') && outcome.epicKey) parts.push(`Jira epic ${outcome.epicKey}`);
  if (types.has('parent')) parts.push('Jira parent-child links');
  if (types.has('configured') || outcome.workItemKeys?.length) parts.push('configured outcome mappings');
  if (parts.length === 0) {
    return mappingType === 'unmapped'
      ? 'Unmapped: no reliable relationship was found.'
      : 'Grouped by a configured outcome mapping.';
  }
  return `Grouped by ${parts.join(' and ')}.`;
}

function buildInterpretationText(args: {
  title: string;
  isUnmapped: boolean;
  isComplete: boolean;
  workItems: OutcomeWorkItemView[];
  criteria: AcceptanceCriterionView[];
  unmetCriteria: string[];
  openCount: number;
  teamOrder: Map<string, number>;
  endDate: string;
}): string {
  const { title, isUnmapped, isComplete, workItems, criteria, unmetCriteria, openCount, teamOrder, endDate } = args;
  if (isUnmapped) {
    return `No Jira epic, parent issue, documented link, or configured mapping relates these ${workItems.length} work items to a functional outcome. They are kept as unmapped work instead of being assigned to an outcome by assumption.`;
  }
  if (isComplete) {
    return `${title} is complete. All ${workItems.length} linked work items are completed and all ${criteria.length} acceptance criteria are satisfied.`;
  }

  const sortByTeam = (items: OutcomeWorkItemView[]): OutcomeWorkItemView[] =>
    [...items].sort((a, b) => {
      const teamA = teamOrder.get(a.team ?? '') ?? 999;
      const teamB = teamOrder.get(b.team ?? '') ?? 999;
      return teamA - teamB || a.key.localeCompare(b.key);
    });
  const describe = (item: OutcomeWorkItemView): string =>
    `${item.title} (${item.team ?? 'Unassigned'})`;
  const completed = sortByTeam(workItems.filter((item) => item.state === 'completed'));
  const inProgress = sortByTeam(workItems.filter((item) => item.state === 'in_progress'));
  const blocked = sortByTeam(workItems.filter((item) => item.state === 'blocked'));
  const pending = sortByTeam(workItems.filter((item) => item.state === 'pending'));

  const sentences: string[] = [];
  if (completed.length > 0) {
    sentences.push(`Completed work: ${completed.map(describe).join('; ')}.`);
  }
  if (inProgress.length > 0) {
    sentences.push(`In progress: ${inProgress.map(describe).join('; ')}.`);
  }
  if (blocked.length > 0) {
    sentences.push(`Blocked work: ${blocked.map(describe).join('; ')}.`);
  }
  if (pending.length > 0) {
    sentences.push(`Pending work: ${pending.map(describe).join('; ')}.`);
  }
  if (unmetCriteria.length > 0 && criteria.length > 0) {
    sentences.push(
      `The ${title} outcome is not yet fully deliverable because ${unmetCriteria.length} of ${criteria.length} acceptance criteria ${unmetCriteria.length === 1 ? 'is' : 'are'} unmet: ${unmetCriteria.join('; ')}.`,
    );
  } else if (openCount > 0) {
    sentences.push(
      `The ${title} outcome is not yet fully deliverable because ${openCount} of ${workItems.length} work items remain open as of ${formatDisplayDate(endDate)}.`,
    );
  }
  if (blockersSentenceNeeded(workItems)) {
    sentences.push('Blocked work stays open and is not counted as complete.');
  }
  return sentences.join(' ');
}

function blockersSentenceNeeded(workItems: OutcomeWorkItemView[]): boolean {
  return workItems.some((item) => item.state === 'blocked');
}

function computeOutcomePulse(args: {
  isUnmapped: boolean;
  isComplete: boolean;
  blockers: FunctionalOutcomeView['blockers'];
  targetDate?: string;
  endDate: string;
  workItems: OutcomeWorkItemView[];
  teamsWithIncompleteWork: string[];
  openCount: number;
}): { pulse: Pulse; explanation: string } {
  const { isUnmapped, isComplete, blockers, targetDate, endDate, workItems, teamsWithIncompleteWork, openCount } = args;
  if (isComplete) {
    return {
      pulse: 'on_track',
      explanation: 'Complete: all work items and acceptance criteria are satisfied, with no active blockers.',
    };
  }
  if (isUnmapped) {
    const blockedCount = workItems.filter((item) => item.state === 'blocked').length;
    return {
      pulse: blockedCount > 0 ? 'needs_attention' : 'on_track',
      explanation: blockedCount > 0
        ? `Unmapped work includes ${blockedCount} blocked item(s).`
        : 'Unmapped work is listed for review; it is not part of a functional outcome.',
    };
  }

  const daysLeft = targetDate ? daysBetween(endDate, targetDate) : undefined;
  const targetSoon = daysLeft !== undefined && daysLeft <= 3;
  const overdueItems = workItems.filter((item) => item.isDelayed);
  const blockerKeys = blockers.map((blocker) => blocker.workItemKey).join(', ');

  if (blockers.length > 0 && (targetSoon || overdueItems.length > 0)) {
    const deadlineText =
      targetDate && daysLeft !== undefined
        ? daysLeft < 0
          ? `the target date (${formatDisplayDate(targetDate)}) has passed`
          : `the target date (${formatDisplayDate(targetDate)}) is within ${daysLeft} day(s)`
        : `${overdueItems.length} work item(s) are overdue`;
    return {
      pulse: 'at_risk',
      explanation: `At risk: ${blockers.length} active blocker(s) (${blockerKeys}) on incomplete work and ${deadlineText}.`,
    };
  }

  const reasons: string[] = [];
  if (blockers.length > 0) {
    reasons.push(`${blockers.length} active blocker(s) (${blockerKeys})`);
  }
  if (overdueItems.length > 0) {
    reasons.push(`${overdueItems.length} overdue work item(s)`);
  }
  if (
    targetDate &&
    daysLeft !== undefined &&
    daysLeft <= 7 &&
    teamsWithIncompleteWork.length >= 2
  ) {
    reasons.push(
      `open work spans ${teamsWithIncompleteWork.length} teams (${teamsWithIncompleteWork.join(', ')}) with ${daysLeft < 0 ? 'an overdue target date' : `a target date ${daysLeft} day(s) away (${formatDisplayDate(targetDate)})`}`,
    );
  }
  if (reasons.length > 0) {
    return { pulse: 'needs_attention', explanation: `Needs attention: ${reasons.join('; ')}.` };
  }
  return {
    pulse: 'on_track',
    explanation: `On track: no active blockers are recorded, but ${openCount} work item(s) remain open${targetDate ? ` with a target date of ${formatDisplayDate(targetDate)}` : ''}.`,
  };
}
