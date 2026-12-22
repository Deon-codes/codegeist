import { describe, expect, it } from 'vitest';
import { buildDashboardData, createDashboardQuery } from '../../src/module/daily-contribution';
import { createContributionSource } from '../src/forge/contribution-source';

const SITE = 'https://example.atlassian.net';
const proj = { key: 'NW', name: 'Northwind' };
const raw = (id: string, key: string, over: Record<string, unknown>) => ({
  id, key,
  fields: {
    summary: `Task ${key}`, status: { name: 'To Do', statusCategory: { key: 'new' } },
    issuetype: { name: 'Task' }, created: '2026-12-01T09:00:00.000Z', updated: '2026-12-20T09:00:00.000Z',
    project: proj, assignee: { accountId: 'acc-1', displayName: 'Dev One' }, ...over,
  },
});
const issues = [
  raw('1', 'NW-1', { summary: 'Auth', issuetype: { name: 'Epic' } }),
  { ...raw('2', 'NW-2', { summary: 'Login API', parent: { key: 'NW-1', fields: { issuetype: { name: 'Epic' } } },
      status: { name: 'Done', statusCategory: { key: 'done' } }, resolutiondate: '2026-12-21T10:00:00.000Z' }),
    changelog: { histories: [{ created: '2026-12-21T10:00:00.000Z', items: [{ field: 'status', fromString: 'In Progress', toString: 'Done' }] }] } },
  raw('3', 'NW-3', { summary: 'Session store', parent: { key: 'NW-1', fields: { issuetype: { name: 'Epic' } } },
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      issuelinks: [{ type: { inward: 'is blocked by', outward: 'blocks' }, inwardIssue: { key: 'NW-4' } }] }),
  raw('4', 'NW-4', { summary: 'Provision database' }),
];
const source = createContributionSource({
  search: { searchIssues: async () => issues as never }, siteUrl: SITE, now: () => '2026-12-22T12:00:00.000Z',
});

describe('live Jira -> Member 2 snapshot', () => {
  it('maps issues, epics and history', async () => {
    const snap = await source.loadSnapshot({ referenceDate: '2026-12-22' });
    expect(snap.isDemoData).toBe(false);
    expect(snap.workItems).toHaveLength(4);
    expect(snap.workItems.find((w) => w.key === 'NW-2')?.statusHistory[0]).toEqual({ from: 'In Progress', to: 'Done', at: '2026-12-21T10:00:00.000Z' });
    expect(snap.outcomes[0]?.acceptanceCriteria.map((c) => c.workItemKey)).toEqual(['NW-2', 'NW-3']);
    expect(snap.workItems[0]?.sourceUrl).toBe(`${SITE}/browse/NW-1`);
  });
  it('reports what Jira cannot tell us instead of inventing it', async () => {
    const snap = await source.loadSnapshot({ referenceDate: '2026-12-22' });
    expect(snap.dataCompleteness.warnings.map((w) => w.code)).toContain('TEAMS_NOT_CONFIGURED');
  });
  it('feeds Member 2\'s real engine: completed work and a blocker are found', async () => {
    const snap = await source.loadSnapshot({ referenceDate: '2026-12-22' });
    const data = buildDashboardData(snap, createDashboardQuery('2026-12-22', 7));
    expect(data.isDemoData).toBe(false);
    expect(data.outcomes[0]?.title).toBe('Auth');
    expect(JSON.stringify(data.brief)).toMatch(/Login API|NW-2/);
    expect(JSON.stringify(data)).toMatch(/NW-4/); // the blocker is surfaced
  });
});
