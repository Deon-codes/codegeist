import type {
  ContributionSnapshot, DataGap, Employee, OutcomeDefinition, Project, StatusCategory, WorkItem, WorkItemLink,
} from '../../../src/shared/contracts/contribution';
import type { JiraSearch } from './ports';

/** Fields Member 2's engine needs. `changelog` gives the status history. */
export const CONTRIBUTION_FIELDS = [
  'summary', 'status', 'assignee', 'priority', 'issuetype', 'created', 'updated', 'duedate',
  'resolutiondate', 'parent', 'labels', 'components', 'issuelinks', 'project',
] as const;

interface RawIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    status?: { name: string; statusCategory?: { key: string } };
    assignee?: { accountId: string; displayName: string; emailAddress?: string } | null;
    priority?: { name: string } | null;
    issuetype?: { name: string };
    created?: string; updated?: string; duedate?: string | null; resolutiondate?: string | null;
    parent?: { key: string; fields?: { issuetype?: { name: string } } } | null;
    labels?: string[];
    components?: { name: string }[];
    issuelinks?: { type: { inward: string; outward: string }; inwardIssue?: { key: string }; outwardIssue?: { key: string } }[];
    project?: { key: string; name: string };
  };
  changelog?: { histories?: { created: string; items: { field: string; fromString?: string | null; toString?: string | null }[] }[] };
}

const PRIORITIES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'] as const;
const category = (key: string | undefined): StatusCategory => (key === 'done' ? 'done' : key === 'indeterminate' ? 'in_progress' : 'todo');

export function toWorkItem(issue: RawIssue, siteUrl: string): WorkItem {
  const f = issue.fields;
  const links: WorkItemLink[] = (f.issuelinks ?? []).flatMap((l) => [
    ...(l.inwardIssue ? [{ type: l.type.inward, targetKey: l.inwardIssue.key }] : []),
    ...(l.outwardIssue ? [{ type: l.type.outward, targetKey: l.outwardIssue.key }] : []),
  ]);
  const priority = PRIORITIES.find((p) => p === f.priority?.name);
  const parentIsEpic = f.parent?.fields?.issuetype?.name === 'Epic';
  return {
    key: issue.key,
    title: f.summary ?? issue.key,
    projectKey: f.project?.key ?? issue.key.split('-')[0] ?? '',
    issueType: f.issuetype?.name ?? 'Task',
    status: f.status?.name ?? 'Unknown',
    statusCategory: category(f.status?.statusCategory?.key),
    ...(priority ? { priority } : {}),
    ...(f.assignee ? { assigneeId: f.assignee.accountId } : {}),
    createdAt: f.created ?? '',
    updatedAt: f.updated ?? f.created ?? '',
    ...(f.duedate ? { dueDate: f.duedate } : {}),
    ...(f.resolutiondate ? { resolvedAt: f.resolutiondate } : {}),
    ...(f.parent ? (parentIsEpic ? { epicKey: f.parent.key } : { parentKey: f.parent.key }) : {}),
    ...(f.labels?.length ? { labels: f.labels } : {}),
    ...(f.components?.length ? { components: f.components.map((c) => c.name) } : {}),
    ...(links.length ? { links } : {}),
    statusHistory: (issue.changelog?.histories ?? []).flatMap((h) =>
      h.items.filter((i) => i.field === 'status').map((i) => ({ from: i.fromString ?? '', to: i.toString ?? '', at: h.created })),
    ),
    sourceUrl: `${siteUrl.replace(/\/$/, '')}/browse/${encodeURIComponent(issue.key)}`,
  };
}

/**
 * Builds Member 2's ContributionSnapshot from live Jira.
 * Never invents data: what Jira cannot tell us (teams, departments, outcome acceptance
 * criteria beyond child issues) is reported as an explicit data gap.
 */
export function createContributionSource(deps: {
  search: JiraSearch;
  siteUrl: string;
  now: () => string;
  projectKeys?: string[];
}) {
  return {
    async loadSnapshot(args: { referenceDate: string }): Promise<ContributionSnapshot> {
      const jql = deps.projectKeys?.length
        ? `project in (${deps.projectKeys.map((k) => `"${k.replace(/"/g, '')}"`).join(',')}) ORDER BY created ASC`
        : 'created >= -365d ORDER BY created ASC';
      const issues = (await deps.search.searchIssues(jql, CONTRIBUTION_FIELDS, true)) as unknown as RawIssue[];
      const items = issues.map((i) => toWorkItem(i, deps.siteUrl));

      const employees = new Map<string, Employee>();
      for (const i of issues) {
        const a = i.fields.assignee;
        if (a) employees.set(a.accountId, { id: a.accountId, name: a.displayName, team: 'Unassigned team', department: 'Unassigned department', ...(a.emailAddress ? { email: a.emailAddress } : {}) });
      }
      const projects = new Map<string, Project>();
      for (const i of issues) if (i.fields.project) projects.set(i.fields.project.key, { key: i.fields.project.key, name: i.fields.project.name });

      // An Epic is a functional outcome; its child issues are its acceptance criteria.
      const outcomes: OutcomeDefinition[] = issues
        .filter((i) => i.fields.issuetype?.name === 'Epic')
        .map((epic) => ({
          id: epic.key,
          title: epic.fields.summary ?? epic.key,
          projectKey: epic.fields.project?.key ?? epic.key.split('-')[0] ?? '',
          epicKey: epic.key,
          ...(epic.fields.duedate ? { targetDate: epic.fields.duedate } : {}),
          acceptanceCriteria: items
            .filter((w) => w.epicKey === epic.key || w.parentKey === epic.key)
            .map((w) => ({ id: `${epic.key}:${w.key}`, label: w.title, workItemKey: w.key })),
        }));

      const warnings: DataGap[] = [];
      if (employees.size > 0) warnings.push({ code: 'TEAMS_NOT_CONFIGURED', message: 'Jira does not hold team or department. Everyone is grouped as "Unassigned team" until teams are configured.' });
      if (issues.length === 0) warnings.push({ code: 'NO_ISSUES', message: 'No Jira issues were returned for this site or project.' });

      return {
        source: 'jira',
        sourceBaseUrl: deps.siteUrl,
        generatedAt: deps.now(),
        referenceDate: args.referenceDate,
        isDemoData: false,
        dataCompleteness: { complete: warnings.length === 0, warnings },
        employees: [...employees.values()],
        projects: [...projects.values()],
        teams: [{ name: 'Unassigned team', department: 'Unassigned department' }],
        outcomes,
        workItems: items,
        integrationNotes: ['Live Jira. Worklogs, comments and Bitbucket evidence are not read yet.'],
      };
    },
  };
}
