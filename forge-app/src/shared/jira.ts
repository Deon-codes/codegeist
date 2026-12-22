import api, { route } from '@forge/api';

/**
 * Shared Jira access for all modules.
 * asUser(): respects the viewer's permissions (use for anything shown to a person).
 * asApp(): app identity (use for scheduled jobs, where no user exists).
 */
export interface JiraIssueLite {
  key: string;
  summary: string;
  status: string;
  statusCategory: 'new' | 'indeterminate' | 'done' | string;
  assigneeAccountId: string | null;
  dueDate: string | null;
  links: { type: string; inwardKey?: string; outwardKey?: string }[];
}

type Requester = 'user' | 'app';

function requester(as: Requester) {
  return as === 'user' ? api.asUser() : api.asApp();
}

export async function searchIssues(jql: string, as: Requester = 'user', maxResults = 50): Promise<JiraIssueLite[]> {
  const res = await requester(as).requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      jql,
      maxResults,
      fields: ['summary', 'status', 'assignee', 'duedate', 'issuelinks'],
    }),
  });
  if (!res.ok) throw new Error(`Jira search failed: ${res.status}`);
  const body = (await res.json()) as { issues?: any[] };
  return (body.issues ?? []).map(toLite);
}

export async function isJiraAdmin(): Promise<boolean> {
  const res = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!res.ok) return false;
  const body = (await res.json()) as { permissions?: { ADMINISTER?: { havePermission?: boolean } } };
  return body.permissions?.ADMINISTER?.havePermission === true;
}

export function toLite(issue: any): JiraIssueLite {
  const f = issue.fields ?? {};
  return {
    key: issue.key,
    summary: f.summary ?? '',
    status: f.status?.name ?? '',
    statusCategory: f.status?.statusCategory?.key ?? '',
    assigneeAccountId: f.assignee?.accountId ?? null,
    dueDate: f.duedate ?? null,
    links: (f.issuelinks ?? []).map((l: any) => ({
      type: l.type?.name ?? '',
      inwardKey: l.inwardIssue?.key,
      outwardKey: l.outwardIssue?.key,
    })),
  };
}
