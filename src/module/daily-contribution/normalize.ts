import type {
  ContributionEvent,
  ContributionEvidence,
  ContributionSnapshot,
  DataGap,
  Employee,
  IdentifiedBlocker,
  NormalizedWorkItem,
  Project,
  StatusCategory,
  StatusTransition,
  WorkItem,
  WorkItemState,
} from '../../shared/contracts/contribution';
import { toDateKey } from './dateUtils';

/** Default status-name classification. Jira's explicit category wins when present. */
export function categorizeStatus(status: string): StatusCategory {
  const normalized = status.trim().toLowerCase();
  if (['done', 'closed', 'resolved', 'completed', 'complete', 'released'].includes(normalized)) {
    return 'done';
  }
  if (
    normalized.includes('progress') ||
    normalized.includes('review') ||
    normalized.includes('development') ||
    normalized.includes('doing') ||
    normalized.includes('blocked') ||
    normalized.includes('testing') ||
    normalized.includes('in review')
  ) {
    return 'in_progress';
  }
  return 'todo';
}

export interface StatusAsOf {
  status: string;
  category: StatusCategory;
  exact: boolean;
  changedAt?: string;
}

function sortedHistory(item: WorkItem): StatusTransition[] {
  return [...item.statusHistory].sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * Reconstruct the status of a work item as of the end of a date using its
 * recorded status transition history. Never assumes the current status applies
 * to an earlier date.
 */
export function getStatusAsOf(item: WorkItem, endDate: string): StatusAsOf {
  const history = sortedHistory(item);
  if (history.length === 0) {
    if (item.resolvedAt && toDateKey(item.resolvedAt) > endDate) {
      return { status: 'In Progress', category: 'in_progress', exact: false };
    }
    const category = item.statusCategory ?? categorizeStatus(item.status);
    return { status: item.status, category, exact: true };
  }
  let status = history[0].from;
  let changedAt: string | undefined;
  for (const transition of history) {
    if (toDateKey(transition.at) <= endDate) {
      status = transition.to;
      changedAt = transition.at;
    }
  }
  return { status, category: categorizeStatus(status), exact: true, changedAt };
}

/** Completion timestamp as of endDate. Uses resolution date or the Done transition. */
export function getCompletionTimestampAsOf(
  item: WorkItem,
  endDate: string,
  statusInfo: StatusAsOf,
): string | undefined {
  if (statusInfo.category !== 'done') return undefined;
  if (item.resolvedAt && toDateKey(item.resolvedAt) <= endDate) return item.resolvedAt;
  const doneTransitions = sortedHistory(item).filter(
    (transition) => toDateKey(transition.at) <= endDate && categorizeStatus(transition.to) === 'done',
  );
  return doneTransitions.length > 0 ? doneTransitions[doneTransitions.length - 1].at : undefined;
}

export function buildDefaultSourceUrl(snapshot: ContributionSnapshot, key: string): string | undefined {
  if (!snapshot.sourceBaseUrl) return undefined;
  return `${snapshot.sourceBaseUrl.replace(/\/+$/, '')}/browse/${key}`;
}

export function makeEvidence(
  snapshot: ContributionSnapshot,
  item: WorkItem,
  eventType: string,
  timestamp: string,
  details?: string,
): ContributionEvidence {
  return {
    sourceSystem: 'jira',
    sourceRecordId: item.key,
    recordTitle: item.title,
    sourceUrl: item.sourceUrl ?? buildDefaultSourceUrl(snapshot, item.key),
    eventType,
    eventTimestamp: timestamp,
    details,
  };
}

export function buildItemEvidence(snapshot: ContributionSnapshot, item: WorkItem): ContributionEvidence[] {
  return [
    makeEvidence(snapshot, item, 'work_item', item.updatedAt, `Status: ${item.status}; type: ${item.issueType}`),
    ...(item.worklogEvidence ?? []),
    ...(item.implementationEvidence ?? []),
  ];
}

/**
 * Identify an active blocker for a work item as of endDate.
 * A blocker comes from a recorded blocked flag/status or an "is blocked by"
 * link to an unfinished work item. Reasons are recorded or derived from links.
 */
export function identifyBlockerForItem(
  item: WorkItem,
  endDate: string,
  snapshot: ContributionSnapshot,
  itemsByKey: Map<string, WorkItem>,
  statusByKey: Map<string, StatusAsOf>,
  team: string | undefined,
  employeesById: Map<string, Employee>,
): IdentifiedBlocker | undefined {
  const ownStatus = statusByKey.get(item.key);
  if (ownStatus && ownStatus.category === 'done') return undefined;

  const explicit = item.blocked;
  let explicitActive = false;
  let blockedSince: string | undefined;
  if (explicit?.isBlocked) {
    if (!explicit.blockedSince || toDateKey(explicit.blockedSince) <= endDate) {
      explicitActive = true;
      blockedSince = explicit.blockedSince;
    }
  }
  const statusBlocked = /blocked/i.test(ownStatus?.status ?? item.status);
  const blockingLinks = (item.links ?? []).filter((link) => /blocked by/i.test(link.type));

  const openTargets: Array<{ key: string; title: string; team?: string }> = [];
  const missingTargets: string[] = [];
  for (const link of blockingLinks) {
    const target = itemsByKey.get(link.targetKey);
    const targetStatus = statusByKey.get(link.targetKey);
    if (!target || !targetStatus) {
      missingTargets.push(link.targetKey);
      continue;
    }
    if (targetStatus.category !== 'done') {
      const targetAssignee = target.assigneeId ? employeesById.get(target.assigneeId) : undefined;
      openTargets.push({ key: target.key, title: target.title, team: target.team ?? targetAssignee?.team });
    }
  }
  const derivedActive = openTargets.length > 0 || missingTargets.length > 0;
  if (!explicitActive && !statusBlocked && !derivedActive) return undefined;

  const primaryTarget = openTargets[0];
  const waitingOnKeys = [
    ...new Set([...openTargets.map((target) => target.key), ...missingTargets]),
  ];
  const waitingOnTeam = explicit?.waitingOnTeam ?? primaryTarget?.team;

  let reasonSource: 'recorded' | 'derived_from_link';
  let reason: string;
  if (explicit?.reason && (explicitActive || statusBlocked)) {
    reasonSource = 'recorded';
    reason = explicit.reason;
  } else if (primaryTarget) {
    reasonSource = 'derived_from_link';
    const teamPart = primaryTarget.team ? ` (${primaryTarget.team})` : '';
    reason = `Waiting for ${primaryTarget.key}${teamPart} to complete: ${primaryTarget.title}.`;
  } else if (missingTargets.length > 0) {
    reasonSource = 'derived_from_link';
    reason = `Waiting for ${missingTargets.join(', ')}; the linked work item was not available in the loaded data.`;
  } else {
    reasonSource = 'recorded';
    reason = 'Status is Blocked; no blocker reason is recorded.';
  }

  const timestamp = blockedSince ?? item.updatedAt;
  const evidence: ContributionEvidence[] = [makeEvidence(snapshot, item, 'work_blocked', timestamp, reason)];
  for (const link of blockingLinks) {
    evidence.push({
      sourceSystem: 'jira',
      sourceRecordId: item.key,
      recordTitle: item.title,
      sourceUrl: item.sourceUrl ?? buildDefaultSourceUrl(snapshot, item.key),
      eventType: 'issue_link',
      eventTimestamp: timestamp,
      details: `Recorded issue link: ${item.key} ${link.type} ${link.targetKey}.`,
    });
  }
  const crossTeam = Boolean(waitingOnTeam && team && waitingOnTeam !== team);
  return {
    workItemKey: item.key,
    title: item.title,
    projectKey: item.projectKey,
    team,
    reason,
    reasonSource,
    waitingOnTeam,
    waitingOnKeys,
    blockedSince,
    crossTeam,
    evidence,
  };
}

export interface ContributionModel {
  snapshot: ContributionSnapshot;
  endDate: string;
  items: NormalizedWorkItem[];
  byKey: Map<string, NormalizedWorkItem>;
  employeesById: Map<string, Employee>;
  projectsByKey: Map<string, Project>;
  gaps: DataGap[];
}

/** Normalize a snapshot into work-item states as of endDate. */
export function normalizeSnapshot(snapshot: ContributionSnapshot, endDate: string): ContributionModel {
  const employeesById = new Map(snapshot.employees.map((employee) => [employee.id, employee]));
  const projectsByKey = new Map(snapshot.projects.map((project) => [project.key, project]));
  const itemsByKey = new Map(snapshot.workItems.map((item) => [item.key, item]));
  const existing = snapshot.workItems.filter((item) => toDateKey(item.createdAt) <= endDate);

  const statusByKey = new Map<string, StatusAsOf>();
  for (const item of existing) statusByKey.set(item.key, getStatusAsOf(item, endDate));

  const gaps: DataGap[] = [];
  const reportedUnknownAssignees = new Set<string>();
  const normalized: NormalizedWorkItem[] = [];

  for (const item of existing) {
    let employee: Employee | undefined;
    if (item.assigneeId) {
      employee = employeesById.get(item.assigneeId);
      if (!employee && !reportedUnknownAssignees.has(item.assigneeId)) {
        reportedUnknownAssignees.add(item.assigneeId);
        gaps.push({
          code: 'unknown_assignee',
          message: `Assignee ${item.assigneeId} is not in the loaded employee list. Their work is shown without an employee name.`,
          relatedRecords: [item.key],
        });
      }
    }
    const statusInfo = statusByKey.get(item.key)!;
    const team = item.team ?? employee?.team;
    const blocker = identifyBlockerForItem(
      item,
      endDate,
      snapshot,
      itemsByKey,
      statusByKey,
      team,
      employeesById,
    );
    let stateAsOf: WorkItemState;
    if (statusInfo.category === 'done') stateAsOf = 'completed';
    else if (blocker) stateAsOf = 'blocked';
    else if (statusInfo.category === 'in_progress') stateAsOf = 'in_progress';
    else stateAsOf = 'pending';

    const completionAt = getCompletionTimestampAsOf(item, endDate, statusInfo);
    const isDelayed = stateAsOf !== 'completed' && Boolean(item.dueDate && item.dueDate < endDate);
    const itemGaps: DataGap[] = [];
    if (stateAsOf === 'completed' && !completionAt) {
      itemGaps.push({
        code: 'unknown_completion_date',
        message: `Work item ${item.key} is Done but has no recorded completion date or Done transition. It is not counted in period completion totals.`,
        relatedRecords: [item.key],
      });
    }
    for (const note of item.dataGaps ?? []) {
      itemGaps.push({ code: 'provider_gap', message: note, relatedRecords: [item.key] });
    }
    gaps.push(...itemGaps);

    normalized.push({
      item,
      employee,
      existsAsOf: true,
      statusAsOf: statusInfo.status,
      categoryAsOf: statusInfo.category,
      stateAsOf,
      completionAt,
      blocker,
      isDelayed,
      evidence: [...buildItemEvidence(snapshot, item), ...(blocker?.evidence ?? [])],
      dataGaps: itemGaps,
    });
  }

  return {
    snapshot,
    endDate,
    items: normalized,
    byKey: new Map(normalized.map((entry) => [entry.item.key, entry])),
    employeesById,
    projectsByKey,
    gaps: dedupeGaps(gaps),
  };
}

export function dedupeGaps(gaps: DataGap[]): DataGap[] {
  const seen = new Set<string>();
  const result: DataGap[] = [];
  for (const gap of gaps) {
    const key = `${gap.code}|${gap.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(gap);
  }
  return result;
}

export function dedupeEvidence(records: ContributionEvidence[]): ContributionEvidence[] {
  const seen = new Set<string>();
  const result: ContributionEvidence[] = [];
  for (const record of records) {
    const key = [
      record.sourceSystem,
      record.sourceRecordId,
      record.eventType,
      record.eventTimestamp,
      record.details ?? '',
    ].join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(record);
  }
  return result;
}

/**
 * Build recorded contribution events from the normalized model.
 * - Completion events come from resolution dates or Done transitions.
 * - Progress events come only from recorded status transitions or recorded
 *   progress updates. Assignment alone never creates an event.
 */
export function buildContributionEvents(model: ContributionModel): ContributionEvent[] {
  const { snapshot, items, employeesById, endDate } = model;
  const events: ContributionEvent[] = [];

  for (const entry of items) {
    const item = entry.item;
    const assignee = item.assigneeId ? employeesById.get(item.assigneeId) : undefined;
    const team = item.team ?? assignee?.team;
    const base = {
      employeeId: assignee?.id,
      employeeName: assignee?.name,
      team,
      projectKey: item.projectKey,
      workItemKey: item.key,
      workItemTitle: item.title,
      workItemStateAtEnd: entry.stateAsOf,
    };

    if (entry.stateAsOf === 'completed' && entry.completionAt) {
      events.push({
        id: `${item.key}:completed:${entry.completionAt}`,
        type: 'work_completed',
        timestamp: entry.completionAt,
        ...base,
        summary: `Completed ${item.key}: ${item.title}`,
        meaningful: true,
        evidence: makeEvidence(
          snapshot,
          item,
          'work_completed',
          entry.completionAt,
          `Status changed to ${entry.statusAsOf}.`,
        ),
        relatedEvidence: [...(item.implementationEvidence ?? []), ...(item.worklogEvidence ?? [])],
        outcomeId: item.outcomeId,
      });
    }

    const history = sortedHistory(item);
    let transitionIndex = 0;
    for (const transition of history) {
      transitionIndex += 1;
      if (toDateKey(transition.at) > endDate) continue;
      if (transition.from === transition.to) continue;
      const fromCategory = categorizeStatus(transition.from);
      const toCategory = categorizeStatus(transition.to);
      if (toCategory !== 'in_progress' || fromCategory === 'done') continue;
      const type = fromCategory === 'todo' ? 'work_started' : 'progress_recorded';
      events.push({
        id: `${item.key}:transition:${transitionIndex}:${transition.at}`,
        type,
        timestamp: transition.at,
        ...base,
        summary: `${type === 'work_started' ? 'Started' : 'Updated'} ${item.key}: ${item.title} (${transition.from} → ${transition.to})`,
        meaningful: true,
        evidence: makeEvidence(
          snapshot,
          item,
          type,
          transition.at,
          `Recorded status transition: ${transition.from} → ${transition.to}.`,
        ),
        relatedEvidence: [],
        outcomeId: item.outcomeId,
      });
    }

    (item.progressUpdates ?? []).forEach((update, index) => {
      if (toDateKey(update.at) > endDate) return;
      const actorId = update.recordedBy ?? item.assigneeId;
      const actor = actorId ? employeesById.get(actorId) : undefined;
      events.push({
        id: `${item.key}:progress:${index}:${update.at}`,
        type: 'progress_recorded',
        timestamp: update.at,
        employeeId: actor?.id,
        employeeName: actor?.name,
        team: actor?.team ?? team,
        projectKey: item.projectKey,
        workItemKey: item.key,
        workItemTitle: item.title,
        workItemStateAtEnd: entry.stateAsOf,
        summary: update.summary,
        meaningful: true,
        evidence: {
          sourceSystem: update.sourceSystem ?? 'jira',
          sourceRecordId: update.sourceRecordId ?? item.key,
          recordTitle: item.title,
          sourceUrl: buildDefaultSourceUrl(snapshot, item.key),
          eventType: 'progress_recorded',
          eventTimestamp: update.at,
          details: update.details ? `${update.summary} — ${update.details}` : update.summary,
        },
        relatedEvidence: [],
        outcomeId: item.outcomeId,
      });
    });
  }

  return events.sort(
    (a, b) => a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id),
  );
}
