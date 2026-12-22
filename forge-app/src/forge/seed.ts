import { failed, type Http } from './http';
import type { ProjectConfig } from '../shared/models';

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

interface SeedTask { key: string; summary: string; dueIn: number; estimate: string; target: 'new' | 'indeterminate' | 'done'; blockedBy?: number }

/** A small realistic project: one epic, four tasks, a blocking chain, work already done and in progress. */
const TASKS: Omit<SeedTask, 'key'>[] = [
  { summary: 'Build login and logout API', dueIn: -2, estimate: '2d', target: 'done' },
  { summary: 'Session handling and token refresh', dueIn: 3, estimate: '3d', target: 'indeterminate', blockedBy: 0 },
  { summary: 'Connect frontend to authentication API', dueIn: 8, estimate: '3d', target: 'new', blockedBy: 1 },
  { summary: 'Security and integration testing', dueIn: 12, estimate: '3d', target: 'new', blockedBy: 2 },
];

/** Creates demo work in a project that already exists. It writes to Jira: call only on an explicit admin click. */
export async function seedDemoProject(http: Http, input: { projectKey: string; accountId: string; today: string; approverName?: string }) {
  const { projectKey, accountId, today } = input;
  const proj = await http.jira('GET', `/rest/api/3/project/${encodeURIComponent(projectKey)}`);
  if (!proj.ok) throw new Error(`Project ${projectKey} was not found. Create it in Jira first (Projects > Create project).`);
  const typeNames = ((proj.body.issueTypes ?? []) as { name: string; subtask?: boolean }[]).filter((t) => !t.subtask).map((t) => t.name);
  const taskType = typeNames.includes('Task') ? 'Task' : typeNames.find((n) => n !== 'Epic') ?? 'Task';
  const hasEpic = typeNames.includes('Epic');

  const create = async (fields: Record<string, unknown>) => {
    const base = { project: { key: projectKey }, ...fields };
    let r = await http.jira('POST', '/rest/api/3/issue', { fields: base });
    if (r.status === 400) { // screen without due date / time tracking / assignee: keep the essentials
      const { summary, issuetype, parent } = fields as { summary: unknown; issuetype: unknown; parent?: unknown };
      r = await http.jira('POST', '/rest/api/3/issue', { fields: { project: { key: projectKey }, summary, issuetype, ...(parent ? { parent } : {}) } });
    }
    if (!r.ok) throw failed('Creating a Jira issue', r);
    return r.body.key as string;
  };

  let epicKey: string | null = null;
  if (hasEpic) epicKey = await create({ summary: 'Customer authentication', issuetype: { name: 'Epic' }, duedate: addDays(today, 14) });

  const tasks: SeedTask[] = [];
  for (const t of TASKS) {
    const key = await create({
      summary: t.summary, issuetype: { name: taskType }, duedate: addDays(today, t.dueIn),
      assignee: { accountId }, timetracking: { originalEstimate: t.estimate, remainingEstimate: t.estimate },
      ...(epicKey ? { parent: { key: epicKey } } : {}),
    });
    tasks.push({ ...t, key });
  }

  // "task is blocked by previous task". In Jira's API, inwardIssue is the blocked issue.
  for (const t of tasks) {
    if (t.blockedBy === undefined) continue;
    const r = await http.jira('POST', '/rest/api/3/issueLink', {
      type: { name: 'Blocks' }, inwardIssue: { key: t.key }, outwardIssue: { key: (tasks[t.blockedBy] as SeedTask).key },
    });
    if (!r.ok) throw failed('Linking issues', r);
  }

  const moved: string[] = [];
  for (const t of tasks) {
    if (t.target === 'new') continue;
    const tr = await http.jira('GET', `/rest/api/3/issue/${encodeURIComponent(t.key)}/transitions`);
    if (!tr.ok) continue;
    const options = (tr.body.transitions ?? []) as { id: string; to: { statusCategory: { key: string } } }[];
    for (const hop of t.target === 'done' ? ['indeterminate', 'done'] : ['indeterminate']) {
      const list = hop === 'indeterminate' && t.target === 'done' ? options : options;
      const next = list.find((o) => o.to.statusCategory.key === hop);
      if (!next) continue;
      const go = await http.jira('POST', `/rest/api/3/issue/${encodeURIComponent(t.key)}/transitions`, { transition: { id: next.id } });
      if (go.ok) {
        moved.push(`${t.key}→${hop}`);
        if (t.target === 'done' && hop === 'indeterminate') {
          const again = await http.jira('GET', `/rest/api/3/issue/${encodeURIComponent(t.key)}/transitions`);
          options.splice(0, options.length, ...((again.body?.transitions ?? []) as typeof options));
        }
      }
    }
  }

  const config: ProjectConfig = {
    projectKey, client: 'Northwind (demo)', managerAccountId: accountId,
    milestones: [{ milestoneId: 'launch', name: 'Authentication launch', committedDate: addDays(today, 14), taskKeys: tasks.map((t) => t.key) }],
    deadlines: [{ date: addDays(today, 14), recordedAt: `${today}T00:00:00.000Z`, approved: true, approvedBy: input.approverName ?? accountId, reason: 'Contract commitment (demo seed)', sourceUrl: '' }],
  };
  return { epicKey, tasks: tasks.map((t) => ({ key: t.key, summary: t.summary })), moved, config };
}

/** Gives open tasks that have no estimate a default one, so a forecast can run. Writes to Jira: call only on an explicit admin click. */
export async function estimateOpenTasks(http: Http, input: { projectKey: string; days: number }) {
  const key = input.projectKey.replace(/"/g, '');
  const found = await http.jira('POST', '/rest/api/3/search/jql', {
    jql: `project = "${key}" AND statusCategory != Done ORDER BY created ASC`, fields: ['summary', 'timetracking', 'issuetype'], maxResults: 100,
  });
  if (!found.ok) throw failed('Finding open tasks', found);
  const open = ((found.body?.issues ?? []) as { key: string; fields: { timetracking?: { originalEstimateSeconds?: number }; issuetype?: { name?: string } } }[])
    .filter((i) => !i.fields.timetracking?.originalEstimateSeconds && i.fields.issuetype?.name !== 'Epic');
  const estimated: string[] = [];
  for (const issue of open) {
    const r = await http.jira('PUT', `/rest/api/3/issue/${encodeURIComponent(issue.key)}`, { fields: { timetracking: { originalEstimate: `${input.days}d`, remainingEstimate: `${input.days}d` } } });
    if (r.ok) estimated.push(issue.key);
  }
  return { estimated, skipped: open.length - estimated.length };
}
