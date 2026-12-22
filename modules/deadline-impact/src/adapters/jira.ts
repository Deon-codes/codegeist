import type { DeadlineRecord, Dependency, Task } from '../types/project';
import type { SourceRef } from '../types/shared';

/**
 * Pure mapping from Jira Cloud REST v3 issue JSON to this module's types.
 * It makes no requests: Member 5's shared client fetches and authorises.
 * Request these fields plus `expand=changelog`.
 */
export const JIRA_FIELDS = [
  'summary', 'status', 'assignee', 'duedate', 'timetracking', 'issuelinks', 'resolutiondate', 'updated',
] as const;

interface LinkedIssue { id: string; key: string }

export interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary: string;
    status: { name: string; statusCategory: { key: string } };
    assignee?: { accountId: string; displayName: string } | null;
    duedate?: string | null;
    timetracking?: { originalEstimateSeconds?: number; remainingEstimateSeconds?: number; timeSpentSeconds?: number };
    issuelinks?: { id: string; type: { name: string }; inwardIssue?: LinkedIssue; outwardIssue?: LinkedIssue }[];
    resolutiondate?: string | null;
    updated: string;
    [field: string]: unknown;
  };
  changelog?: { histories: { id: string; created: string; author?: { displayName: string }; items: { field: string; to?: string | null }[] }[] };
}

export interface JiraMappingConfig {
  siteUrl: string;
  /** Site-specific custom field that holds the planned start date. */
  startDateField?: string;
  /** Status names that mean "not in this delivery". Site-specific. */
  deferredStatuses?: string[];
  /** Link types where the first issue must finish first. */
  hardLinkTypes?: string[];
  /** Link types for a preferred order that may be overlapped. */
  softLinkTypes?: string[];
  teamOf?: (accountId: string | null) => string;
}

const hours = (seconds: number | undefined): number | null => (seconds === undefined ? null : seconds / 3600);
const dateOf = (value: unknown): string | null => (typeof value === 'string' && value.length >= 10 ? value.slice(0, 10) : null);

function sourceOf(issue: JiraIssue, siteUrl: string): SourceRef {
  return {
    evidenceId: `jira:${issue.key}`,
    source: 'jira',
    sourceId: issue.key,
    title: `${issue.key} ${issue.fields.summary}`,
    url: `${siteUrl.replace(/\/$/, '')}/browse/${encodeURIComponent(issue.key)}`,
    recordedAt: issue.fields.updated,
  };
}

export function mapJiraTask(issue: JiraIssue, config: JiraMappingConfig): Task {
  const { fields } = issue;
  const category = fields.status.statusCategory.key;
  const deferred = config.deferredStatuses?.some((name) => name.toLowerCase() === fields.status.name.toLowerCase());
  const time = fields.timetracking ?? {};
  // Jira fills "remaining" with the original estimate until someone logs work,
  // so an untouched figure is treated as an estimate, not as a report.
  const untouched = !time.timeSpentSeconds && time.remainingEstimateSeconds === time.originalEstimateSeconds;
  const accountId = fields.assignee?.accountId ?? null;
  return {
    taskId: issue.id,
    key: issue.key,
    title: fields.summary,
    status: category === 'done' ? (deferred ? 'deferred' : 'done') : deferred ? 'deferred' : category === 'indeterminate' ? 'in_progress' : 'todo',
    assigneeIds: accountId ? [accountId] : [],
    team: config.teamOf?.(accountId) ?? 'Unassigned team',
    estimateHours: hours(time.originalEstimateSeconds),
    remainingHours: untouched ? null : hours(time.remainingEstimateSeconds),
    spentHours: hours(time.timeSpentSeconds),
    progressPercent: null,
    plannedStart: config.startDateField ? dateOf(fields[config.startDateField]) : null,
    plannedFinish: dateOf(fields.duedate),
    actualStart: null,
    actualFinish: category === 'done' ? dateOf(fields.resolutiondate) : null,
    updatedAt: fields.updated,
    source: sourceOf(issue, config.siteUrl),
  };
}

/**
 * Each link appears on both issues. On an issue, `inwardIssue` is the one that
 * blocks it, and `outwardIssue` is the one it blocks.
 */
export function mapJiraDependencies(issues: JiraIssue[], config: JiraMappingConfig): Dependency[] {
  const hard = config.hardLinkTypes ?? ['Blocks'];
  const soft = config.softLinkTypes ?? [];
  const found = new Map<string, Dependency>();
  for (const issue of issues) {
    for (const link of issue.fields.issuelinks ?? []) {
      const type = hard.includes(link.type.name) ? 'hard' : soft.includes(link.type.name) ? 'soft' : null;
      const other = link.inwardIssue ?? link.outwardIssue;
      if (!type || !other) continue;
      const [first, second] = link.inwardIssue ? [other, issue] : [issue, other];
      found.set(link.id, {
        dependencyId: link.id,
        from: first.id,
        to: second.id,
        type,
        reason: `${first.key} ${link.type.name.toLowerCase()} ${second.key} in Jira.`,
        source: sourceOf(issue, config.siteUrl),
      });
    }
  }
  return [...found.values()];
}

/**
 * Due-date edits on a release or epic issue, as unapproved proposals. An edit in
 * Jira is not client approval, so these never move the deadline by themselves.
 */
export function mapDueDateChanges(issue: JiraIssue, config: JiraMappingConfig): DeadlineRecord[] {
  return (issue.changelog?.histories ?? []).flatMap((history) =>
    history.items.flatMap((item): DeadlineRecord[] => {
      const date = item.field === 'duedate' ? dateOf(item.to) : null;
      if (!date) return [];
      return [{
        date,
        recordedAt: history.created,
        approved: false,
        approvedBy: null,
        reason: `Due date changed in Jira by ${history.author?.displayName ?? 'an unknown user'}.`,
        source: { ...sourceOf(issue, config.siteUrl), evidenceId: `jira:${issue.key}:${history.id}`, recordedAt: history.created },
      }];
    }),
  );
}
