import { describe, expect, it } from 'vitest';
import { handleApi, type Caller } from '../src/api/router';
import { seedDemoProject } from '../src/forge/seed';
import { createServices } from '../src/forge/services';
import { memoryStore } from '../src/forge/store';
import { fakeJira } from './fake-jira';

const NOW = '2026-12-22T12:00:00.000Z';
const lead: Caller = { accountId: 'acc-1', name: 'Dev One', role: 'admin', siteUrl: 'https://x.atlassian.net' };
const worker: Caller = { ...lead, role: 'employee' };

async function boot() {
  const jira = fakeJira();
  const s = createServices({ siteUrl: lead.siteUrl, http: jira.http, store: memoryStore(), now: () => NOW });
  const seeded = await seedDemoProject(jira.http, { projectKey: 'NW', accountId: 'acc-1', today: '2026-12-22' });
  await s.config.put(seeded.config);
  const call = (c: Caller, method: string, path: string, body?: unknown) => handleApi(s, c, { method, path, body });
  return { s, call, jira };
}

describe('workspace API on live Jira', () => {
  it('signs the Jira user in as a lead or an employee, with no login page', async () => {
    const { call } = await boot();
    const a = (await call(lead, 'GET', '/api/auth/me')).body;
    expect(a.user.role).toBe('PROJECT_LEAD');
    expect(a.workspaces).toEqual(['lead', 'employee']);
    expect(a.managedProjectIds).toEqual(['NW']);
    const b = (await call(worker, 'GET', '/api/auth/me')).body;
    expect(b.user.role).toBe('EMPLOYEE');
    expect(b.managedProjectIds).toEqual([]);
  });
  it('shows an employee the Jira tasks assigned to them', async () => {
    const { call } = await boot();
    const w = (await call(worker, 'GET', '/api/workspace')).body;
    expect(w.demo).toBe(false);
    expect(w.tasks.map((t: any) => t.title)).toContain('Session handling and token refresh');
  });
  it('keeps employees out of lead endpoints', async () => {
    const { call } = await boot();
    const r = await call(worker, 'GET', '/api/lead/projects');
    expect(r.status).toBe(403);
  });
  it('gives leads the project view with tasks, people, deadline and a revision', async () => {
    const { call } = await boot();
    const r = (await call(lead, 'GET', '/api/lead/projects')).body;
    expect(r.projects[0].key).toBe('NW');
    expect(r.projects[0].tasks.length).toBeGreaterThanOrEqual(4);
    expect(r.projects[0].deadlines.some((d: any) => d.approved)).toBe(true);
    expect(typeof r.revision).toBe('string');
  });
  it('lets a lead assign a task and the owner sees it', async () => {
    const { call } = await boot();
    const made = await call(lead, 'POST', '/api/lead/projects/NW/tasks', { title: 'Write release notes', assigneeId: 'acc-1', dueDate: '2026-12-28', priority: 'high', estimateHours: 4 });
    expect(made.status).toBe(200);
    const w = (await call(worker, 'GET', '/api/workspace')).body;
    expect(w.tasks.map((t: any) => t.title)).toContain('Write release notes');
    const audit = (await call(lead, 'GET', '/api/lead/audit')).body;
    expect(audit[0].action).toBe('Task assigned');
  });
  it('records a new approved deadline through the lead endpoint', async () => {
    const { call, s } = await boot();
    const r = await call(lead, 'POST', '/api/lead/projects/NW/deadline', { date: '2027-02-01', reason: 'Client moved the launch' });
    expect(r.status).toBe(200);
    expect((await s.config.get('NW'))?.deadlines.at(-1)?.date).toBe('2027-02-01');
  });
  it('turns a pasted meeting into commitments for the employee', async () => {
    const { call } = await boot();
    const r = await call(worker, 'POST', '/api/workspace/meetings/process', {
      meetingId: 'm1', title: 'Planning', date: '2026-12-22', projectId: 'NW', sourceReference: 'Planning, 22 Dec', participants: ['Dev One'],
      transcript: 'Summary: Planning.\nAction: Finish the audit log | assignee: Dev One | due: 2026-12-30 | priority: high',
    });
    expect(r.status).toBe(200);
    expect(r.body.meetings[0].meetingId).toBe('m1');
    expect(r.body.tasks.some((t: any) => /audit log/i.test(t.title))).toBe(true);
  });
  it('reports progress on an assigned task, which leads then see', async () => {
    const { call } = await boot();
    const w = (await call(worker, 'GET', '/api/workspace')).body;
    const mine = w.tasks.find((t: any) => t.title.startsWith('Session handling'));
    const r = await call(worker, 'POST', '/api/workspace/tasks/progress', { commitmentId: mine.commitmentId, progressPercent: 60, note: 'Refresh works' });
    expect(r.status).toBe(200);
    const view = (await call(lead, 'GET', '/api/lead/projects')).body.projects[0];
    expect(JSON.stringify(view.contributions)).toContain('Refresh works');
  });
  it('answers unsupported routes with a clear error, not a crash', async () => {
    const { call } = await boot();
    expect((await call(lead, 'GET', '/api/google/connect')).status).toBe(404);
  });
});

describe('setup helpers and the live daily source', () => {
  it('serves the live ContributionSnapshot to leads only', async () => {
    const { call } = await boot();
    const r = await call(lead, 'GET', '/api/daily/snapshot');
    expect(r.status).toBe(200);
    expect(r.body.isDemoData).toBe(false);
    expect(r.body.workItems.length).toBeGreaterThanOrEqual(4);
    expect((await call(worker, 'GET', '/api/daily/snapshot')).status).toBe(403);
  });
  it('adds a default estimate only to open tasks that have none', async () => {
    const { jira } = await boot();
    const { estimateOpenTasks } = await import('../src/forge/seed');
    jira.issues.push({ id: '90', key: 'NW-90', fields: { summary: 'Bare', issuetype: { name: 'Task' }, status: { name: 'To Do', statusCategory: { key: 'new' } }, issuelinks: [] }, transitions: [] });
    const out = await estimateOpenTasks(jira.http, { projectKey: 'NW', days: 1 });
    expect(out.estimated).toContain('NW-90');
    expect(jira.issues.find((i: any) => i.key === 'NW-90').fields.timetracking.originalEstimate).toBe('1d');
  });
});
