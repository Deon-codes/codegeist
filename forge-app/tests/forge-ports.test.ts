import { describe, expect, it } from 'vitest';
import { createDeadlineProvider } from '../src/forge/providers';
import { createForgeProjectDataPort, type ForgePortDeps, type JiraRequester } from '../src/forge/ports';
import type { JiraIssue, ProjectConfig } from '../src/shared/models';

const SITE = 'https://example.atlassian.net';
const issue = (id: string, key: string, cat: 'new' | 'indeterminate' | 'done', extra: Partial<JiraIssue['fields']> = {}): JiraIssue => ({
  id, key,
  fields: {
    summary: `Task ${key}`,
    status: { name: cat === 'done' ? 'Done' : cat === 'new' ? 'To Do' : 'In Progress', statusCategory: { key: cat } },
    assignee: { accountId: 'acc-1', displayName: 'Dev One' },
    duedate: '2027-01-10',
    timetracking: { originalEstimateSeconds: 8 * 3600, remainingEstimateSeconds: 8 * 3600 },
    updated: '2026-12-20T10:00:00.000Z',
    ...extra,
  },
});

const issues: JiraIssue[] = [
  issue('1', 'NW-1', 'done', { resolutiondate: '2026-12-18T10:00:00.000Z' }),
  issue('2', 'NW-2', 'indeterminate', {
    issuelinks: [{ id: '10', type: { name: 'Blocks' }, inwardIssue: { id: '1', key: 'NW-1' } }],
  }),
  issue('3', 'NW-3', 'new', {
    issuelinks: [{ id: '11', type: { name: 'Blocks' }, inwardIssue: { id: '2', key: 'NW-2' } }],
  }),
];

const config: ProjectConfig = {
  projectKey: 'NW', client: 'Northwind', managerAccountId: 'mgr-1',
  milestones: [{ milestoneId: 'm1', name: 'Launch', committedDate: '2027-01-15', taskKeys: ['NW-3', 'NOPE-9'] }],
  deadlines: [{ date: '2027-01-15', recordedAt: '2026-12-01T00:00:00.000Z', approved: true, approvedBy: 'client', reason: 'Contract', sourceUrl: `${SITE}/wiki/contract` }],
};

const calls: string[] = [];
const jira: JiraRequester = {
  async searchIssues(jql) { calls.push(jql); return issues; },
  async listProjects() { return [{ key: 'NW', name: 'Northwind' }]; },
};
const deps = (cfg: ProjectConfig | null = config): ForgePortDeps => ({
  jira, siteUrl: SITE, getConfig: async () => cfg ?? undefined, today: () => '2026-12-22',
});

describe('ForgeProjectDataPort', () => {
  it('maps Jira issues, links and config into a project snapshot', async () => {
    const p = await createForgeProjectDataPort(deps()).loadProject('NW');
    expect(p.name).toBe('Northwind');
    expect(p.client).toBe('Northwind');
    expect(p.isDemo).toBe(false);
    expect(p.tasks.map((t) => t.key)).toEqual(['NW-1', 'NW-2', 'NW-3']);
    expect(p.tasks[0]?.status).toBe('done');
    expect(p.dependencies.map((d) => [d.from, d.to])).toEqual([['1', '2'], ['2', '3']]);
    expect(p.people).toHaveLength(1);
    // unknown task keys in a milestone are dropped, not invented
    expect(p.milestones[0]?.taskIds).toEqual(['3']);
    expect(p.deadlines.find((d) => d.approved)?.date).toBe('2027-01-15');
  });
  it('strips quotes from the project key before building JQL', async () => {
    calls.length = 0;
    await createForgeProjectDataPort(deps()).loadProject('N"W');
    expect(calls[0]).toContain('project = "NW"');
  });
  it('works without config: no approved deadline, no invented client', async () => {
    const p = await createForgeProjectDataPort(deps(null)).loadProject('NW');
    expect(p.client).toBe('');
    expect(p.deadlines.some((d) => d.approved)).toBe(false);
  });
});

describe('deadline provider (Jira -> Member 3 engine -> DeliveryForecast)', () => {
  it('produces a forecast for a configured project', async () => {
    const out = await createDeadlineProvider(deps(), {}, () => '2026-12-22T00:00:00.000Z')('NW');
    expect(out).toHaveLength(1);
    expect(out[0]?.approvedDeadline).toBe('2027-01-15');
    expect(out[0]?.criticalPath.length).toBeGreaterThan(0);
  });
  it('returns no forecast without an approved deadline instead of guessing', async () => {
    const out = await createDeadlineProvider(deps(null), {}, () => '2026-12-22T00:00:00.000Z')('NW');
    expect(out).toEqual([]);
  });
});
