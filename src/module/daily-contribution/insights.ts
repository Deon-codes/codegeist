import type {
  BriefItem,
  ContributionEvent,
  ContributionSnapshot,
  DailyLeadershipBrief,
  DashboardQuery,
  FunctionalOutcomeView,
  LeadershipOverview,
} from '../../shared/contracts/contribution';
import { formatDisplayDate, toDateKey } from './dateUtils';
import { dedupeEvidence, type ContributionModel } from './normalize';
import type { WorkItemMapping } from './outcomes';
import { matchesScope, stateLabel } from './scope';
import { uniqueBlockers } from './aggregate';

/**
 * Build the daily leadership brief for query.endDate using deterministic rules.
 * Every statement links to source evidence. Inferred risks are labelled
 * separately from confirmed facts. No LLM or Rovo call is used.
 */
export function buildDailyLeadershipBrief(args: {
  snapshot: ContributionSnapshot;
  model: ContributionModel;
  events: ContributionEvent[];
  outcomes: FunctionalOutcomeView[];
  overview: LeadershipOverview;
  query: DashboardQuery;
  mapping: Map<string, WorkItemMapping>;
}): DailyLeadershipBrief {
  const { snapshot, model, events, outcomes, overview, query, mapping } = args;
  const day = query.endDate;
  const scopedItems = model.items.filter((entry) => matchesScope(entry, query));
  const scopedKeys = new Set(scopedItems.map((entry) => entry.item.key));
  const dayEvents = events.filter(
    (event) => toDateKey(event.timestamp) === day && scopedKeys.has(event.workItemKey),
  );
  const outcomeById = new Map(outcomes.map((outcome) => [outcome.id, outcome]));

  const dayCompleted = dayEvents.filter((event) => event.type === 'work_completed');
  const dayProgress = dayEvents.filter(
    (event) =>
      (event.type === 'work_started' || event.type === 'progress_recorded') &&
      event.workItemStateAtEnd !== 'completed',
  );

  const itemEvidence = (event: ContributionEvent) => [event.evidence, ...event.relatedEvidence];
  const outcomeForEvent = (event: ContributionEvent): FunctionalOutcomeView | undefined => {
    const outcomeId = mapping.get(event.workItemKey)?.outcomeId;
    return outcomeId ? outcomeById.get(outcomeId) : undefined;
  };

  /* 1. What was achieved */
  const achieved: BriefItem[] = [];
  for (const event of dayCompleted) {
    achieved.push({
      text: `Completed ${event.workItemKey}: ${event.workItemTitle} — ${event.team ?? 'Unassigned'}${event.employeeName ? `, ${event.employeeName}` : ''}.`,
      kind: 'confirmed',
      evidence: itemEvidence(event),
      outcomeId: mapping.get(event.workItemKey)?.outcomeId ?? undefined,
      projectKey: event.projectKey,
    });
  }

  const dayActivity = [...dayCompleted, ...dayProgress];
  const advancedOutcomeIds = [
    ...new Set(
      dayActivity
        .map((event) => mapping.get(event.workItemKey)?.outcomeId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  for (const outcome of outcomes) {
    if (outcome.isUnmapped || !advancedOutcomeIds.includes(outcome.id)) continue;
    const outcomeEvents = dayActivity.filter(
      (event) => mapping.get(event.workItemKey)?.outcomeId === outcome.id,
    );
    const keys = [...new Set(outcomeEvents.map((event) => event.workItemKey))];
    achieved.push({
      text: `${outcome.title} advanced on this day through ${keys.join(', ')}.`,
      kind: 'confirmed',
      evidence: dedupeEvidence(outcomeEvents.flatMap(itemEvidence)),
      outcomeId: outcome.id,
      projectKey: outcome.projectKey,
    });
  }

  for (const event of dayProgress) {
    achieved.push({
      text: `Progress recorded on ${event.workItemKey}: ${event.workItemTitle} — ${event.summary} (${event.team ?? 'Unassigned'}${event.employeeName ? `, ${event.employeeName}` : ''}).`,
      kind: 'confirmed',
      evidence: itemEvidence(event),
      outcomeId: mapping.get(event.workItemKey)?.outcomeId ?? undefined,
      projectKey: event.projectKey,
    });
  }

  const activityByOutcome = new Map<string, ContributionEvent[]>();
  for (const event of dayActivity) {
    const outcome = outcomeForEvent(event);
    if (!outcome || outcome.isUnmapped) continue;
    const list = activityByOutcome.get(outcome.id) ?? [];
    list.push(event);
    activityByOutcome.set(outcome.id, list);
  }
  for (const [outcomeId, outcomeEvents] of activityByOutcome) {
    const teams = [...new Set(outcomeEvents.map((event) => event.team ?? 'Unassigned'))].sort();
    if (teams.length < 2) continue;
    const outcome = outcomeById.get(outcomeId);
    if (!outcome) continue;
    achieved.push({
      text: `Cross-team progress on ${outcome.title}: ${teams.join(', ')} recorded completed work or progress on this day.`,
      kind: 'confirmed',
      evidence: dedupeEvidence(outcomeEvents.flatMap(itemEvidence)),
      outcomeId: outcome.id,
      projectKey: outcome.projectKey,
    });
  }

  /* 2. What remains */
  const remaining: BriefItem[] = [];
  const incompleteOutcomes = outcomes.filter((outcome) => !outcome.isUnmapped && !outcome.isComplete);
  for (const outcome of incompleteOutcomes) {
    const open = outcome.progress.total - outcome.progress.completed;
    const unmetText =
      outcome.unmetCriteria.length > 0
        ? `Unmet acceptance criteria: ${outcome.unmetCriteria.join('; ')}.`
        : `${open} of ${outcome.progress.total} work items remain open.`;
    remaining.push({
      text: `${outcome.title} is not yet complete as of ${formatDisplayDate(day)}. ${unmetText}`,
      kind: 'confirmed',
      evidence: outcome.evidence,
      outcomeId: outcome.id,
      projectKey: outcome.projectKey,
    });
  }

  const reportedRemainingKeys = new Set<string>();
  for (const outcome of incompleteOutcomes) {
    for (const item of outcome.workItems) {
      if (item.state === 'completed') continue;
      if (item.team === 'Integration') {
        reportedRemainingKeys.add(item.key);
        remaining.push({
          text: `Outstanding integration task: ${item.key} ${item.title} (${stateLabel(item.state)}; assigned to ${item.assigneeName ?? 'Unassigned'}) in ${outcome.title}.`,
          kind: 'confirmed',
          evidence: item.evidence,
          outcomeId: outcome.id,
          projectKey: outcome.projectKey,
        });
      }
    }
  }
  for (const outcome of incompleteOutcomes) {
    for (const item of outcome.workItems) {
      if (item.state === 'completed' || reportedRemainingKeys.has(item.key)) continue;
      const labels = (model.byKey.get(item.key)?.item.labels ?? []).map((label) => label.toLowerCase());
      const isReviewOrTest =
        item.team === 'QA' ||
        /test|review/.test(item.issueType.toLowerCase()) ||
        labels.some((label) => /review|test|qa/.test(label));
      if (!isReviewOrTest) continue;
      reportedRemainingKeys.add(item.key);
      remaining.push({
        text: `Pending review or testing: ${item.key} ${item.title} (${item.team ?? 'Unassigned'}${item.assigneeName ? `, ${item.assigneeName}` : ''}; ${stateLabel(item.state)}) in ${outcome.title}.`,
        kind: 'confirmed',
        evidence: item.evidence,
        outcomeId: outcome.id,
        projectKey: outcome.projectKey,
      });
    }
  }

  /* 3. What is blocked */
  const scopedBlockers = uniqueBlockers(scopedItems);
  const blocked: BriefItem[] = scopedBlockers.map((blocker) => {
    const parts = [`Blocked: ${blocker.workItemKey} ${blocker.title} (${blocker.team ?? 'Unassigned'}).`];
    parts.push(`Reason: ${blocker.reason}`);
    if (blocker.waitingOnTeam) parts.push(`Waiting on team: ${blocker.waitingOnTeam}.`);
    if (blocker.waitingOnKeys.length > 0) parts.push(`Waiting on: ${blocker.waitingOnKeys.join(', ')}.`);
    if (blocker.blockedSince) parts.push(`Blocked since ${formatDisplayDate(toDateKey(blocker.blockedSince))}.`);
    return {
      text: parts.join(' '),
      kind: 'confirmed' as const,
      evidence: blocker.evidence,
      outcomeId: mapping.get(blocker.workItemKey)?.outcomeId ?? undefined,
      projectKey: blocker.projectKey,
    };
  });

  /* 4. What needs attention */
  const needsAttention: BriefItem[] = [];
  for (const outcome of incompleteOutcomes) {
    const open = outcome.progress.total - outcome.progress.completed;
    const reason =
      outcome.unmetCriteria.length > 0
        ? `Unmet acceptance criteria: ${outcome.unmetCriteria.join('; ')}.`
        : `${open} work item(s) remain open.`;
    needsAttention.push({
      text: `${outcome.title} cannot yet be considered complete. ${reason}`,
      kind: 'confirmed',
      evidence: outcome.evidence,
      outcomeId: outcome.id,
      projectKey: outcome.projectKey,
    });
  }
  for (const blocker of scopedBlockers.filter((entry) => entry.crossTeam)) {
    needsAttention.push({
      text: `Cross-team handoff: ${blocker.workItemKey} (${blocker.team ?? 'Unassigned'}) is waiting on ${blocker.waitingOnTeam ?? 'another team'}${blocker.waitingOnKeys.length > 0 ? ` (${blocker.waitingOnKeys.join(', ')})` : ''}.`,
      kind: 'confirmed',
      evidence: blocker.evidence,
      outcomeId: mapping.get(blocker.workItemKey)?.outcomeId ?? undefined,
      projectKey: blocker.projectKey,
    });
  }
  for (const outcome of outcomes) {
    if (outcome.isUnmapped) continue;
    for (const risk of outcome.inferredRisks) {
      needsAttention.push({
        text: risk,
        kind: 'inferred',
        evidence: outcome.evidence,
        outcomeId: outcome.id,
        projectKey: outcome.projectKey,
      });
    }
    if (outcome.pulse === 'at_risk') {
      needsAttention.push({
        text: `Manager attention suggested (inferred): ${outcome.title} is marked at risk. ${outcome.pulseExplanation}`,
        kind: 'inferred',
        evidence: outcome.evidence,
        outcomeId: outcome.id,
        projectKey: outcome.projectKey,
      });
    }
  }

  /* 5. Overall project pulse */
  const realOutcomes = outcomes.filter((outcome) => !outcome.isUnmapped);
  const atRisk = realOutcomes.filter((outcome) => outcome.pulse === 'at_risk');
  const needs = realOutcomes.filter((outcome) => outcome.pulse === 'needs_attention');
  const complete = realOutcomes.filter((outcome) => outcome.isComplete);
  const onTrackIncomplete = realOutcomes.filter(
    (outcome) => !outcome.isComplete && outcome.pulse === 'on_track',
  );
  const facts: string[] = [
    `Pulse assessed on ${formatDisplayDate(day)} from recorded work item data${snapshot.isDemoData ? ' (Demo Data)' : ''}.`,
    `Outcomes in view: ${realOutcomes.length} — ${atRisk.length} at risk, ${needs.length} need attention, ${complete.length} complete, ${onTrackIncomplete.length} on track and incomplete.`,
    `Active blockers on scoped work items: ${scopedBlockers.length}${scopedBlockers.length > 0 ? ` (${scopedBlockers.map((blocker) => blocker.workItemKey).join(', ')})` : ''}.`,
    `Open scoped work items as of this day: ${scopedItems.filter((entry) => entry.stateAsOf !== 'completed').length}.`,
  ];

  return {
    date: day,
    pulse: overview.pulse,
    pulseExplanation: overview.pulseExplanation,
    achieved,
    remaining,
    blocked,
    needsAttention,
    facts,
    inferredRisks: overview.inferredRisks,
    isEmptyDay: dayEvents.length === 0,
  };
}

