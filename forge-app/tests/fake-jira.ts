import type { Http, HttpResult } from '../src/forge/http';

/** A small in-memory Jira: creates, links, transitions and searches issues. Mirrors the REST shapes the app uses. */
export function fakeJira(projectKey = 'NW') {
  let n = 0;
  const issues: any[] = [];
  const ok = (body: unknown, status = 200): HttpResult => ({ ok: true, status, body });
  const bad = (status: number, body: unknown = 'error'): HttpResult => ({ ok: false, status, body });
  const statusOf = (cat: string) => ({ name: cat === 'done' ? 'Done' : cat === 'new' ? 'To Do' : 'In Progress', statusCategory: { key: cat } });
  const find = (key: string) => issues.find((i) => i.key === key);
  const project = { key: projectKey, name: 'Northwind', issueTypes: [{ name: 'Epic' }, { name: 'Task' }, { name: 'Sub-task', subtask: true }] };
  const me = { accountId: 'acc-1', displayName: 'Dev One', accountType: 'atlassian', active: true };
  const calls: string[] = [];

  const http: Http = {
    async jira(method, path, body: any) {
      calls.push(`${method} ${path}`);
      if (method === 'GET' && path.startsWith('/rest/api/3/project/search')) return ok({ values: [{ key: projectKey, name: 'Northwind' }] });
      if (method === 'GET' && path === `/rest/api/3/project/${projectKey}`) return ok(project);
      if (method === 'GET' && path.startsWith('/rest/api/3/project/')) return bad(404);
      if (method === 'GET' && path.startsWith('/rest/api/3/users/search')) return ok([me]);
      if (method === 'POST' && path === '/rest/api/3/search/jql') {
        const found = issues.map((i) => ({ ...i, fields: { ...i.fields } }));
        return ok({ issues: found });
      }
      if (method === 'POST' && path === '/rest/api/3/issue') {
        const f = body.fields;
        if (f.timetracking && process.env.FAKE_NO_TIMETRACKING) return bad(400);
        const key = `${projectKey}-${++n}`;
        const parent = f.parent ? { key: f.parent.key, fields: { issuetype: { name: find(f.parent.key)?.fields.issuetype.name } } } : undefined;
        issues.push({
          id: String(n), key,
          fields: {
            summary: f.summary, issuetype: f.issuetype, project: { key: projectKey, name: 'Northwind' }, status: statusOf('new'),
            created: '2026-12-10T09:00:00.000Z', updated: '2026-12-22T09:00:00.000Z', duedate: f.duedate ?? null,
            assignee: f.assignee ? { accountId: f.assignee.accountId, displayName: 'Dev One' } : null,
            timetracking: f.timetracking ? { originalEstimateSeconds: 2 * 8 * 3600, remainingEstimateSeconds: 2 * 8 * 3600 } : undefined,
            parent, issuelinks: [], description: f.description,
          },
          transitions: ['new', 'indeterminate', 'done'],
        });
        return ok({ key }, 201);
      }
      if (method === 'POST' && path === '/rest/api/3/issueLink') {
        const blocked = find(body.inwardIssue.key); const blocker = find(body.outwardIssue.key);
        const type = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
        blocked.fields.issuelinks.push({ id: `L${blocked.key}-${blocker.key}`, type, inwardIssue: { id: blocker.id, key: blocker.key } });
        blocker.fields.issuelinks.push({ id: `L${blocked.key}-${blocker.key}`, type, outwardIssue: { id: blocked.id, key: blocked.key } });
        return ok(null, 201);
      }
      const t = /^\/rest\/api\/3\/issue\/([^/]+)\/transitions$/.exec(path);
      if (t) {
        const i = find(decodeURIComponent(t[1] as string));
        if (method === 'GET') return ok({ transitions: i.transitions.filter((c: string) => c !== i.fields.status.statusCategory.key).map((c: string) => ({ id: c, to: { statusCategory: { key: c } } })) });
        i.fields.status = statusOf(body.transition.id);
        if (body.transition.id === 'done') i.fields.resolutiondate = '2026-12-21T10:00:00.000Z';
        return ok(null, 204);
      }
      const u = /^\/rest\/api\/3\/issue\/([^/]+)$/.exec(path);
      if (u && method === 'PUT') { const i = find(decodeURIComponent(u[1] as string)); Object.assign(i.fields, body.fields); return ok(null, 204); }
      return bad(404, `unhandled ${method} ${path}`);
    },
    async confluence(_m, path) {
      calls.push(`GET ${path}`);
      if (path.startsWith('/wiki/api/v2/spaces?keys=')) return ok({ results: [{ id: 'sp1' }] });
      if (path.startsWith('/wiki/api/v2/spaces/sp1/pages')) {
        return ok({ results: [{ id: 'p1', title: 'Release notes', createdAt: '2026-12-15T09:00:00.000Z', body: { storage: { value: '<p>Users can log in with email and password.</p>' } }, _links: { webui: '/spaces/NW/pages/p1' } }] });
      }
      return bad(404);
    },
  };
  return { http, issues, calls };
}
