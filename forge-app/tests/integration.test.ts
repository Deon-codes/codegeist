import { describe, expect, it } from 'vitest';
import { seedDemoProject } from '../src/forge/seed';
import { createServices } from '../src/forge/services';
import { memoryStore } from '../src/forge/store';
import { fakeJira } from './fake-jira';

const SITE = 'https://example.atlassian.net';
const NOW = '2026-12-22T12:00:00.000Z';
const boot = async () => {
  const jira = fakeJira();
  const store = memoryStore();
  const s = createServices({ siteUrl: SITE, http: jira.http, store, now: () => NOW });
  const seeded = await seedDemoProject(jira.http, { projectKey: 'NW', accountId: 'acc-1', today: '2026-12-22' });
  await s.config.put(seeded.config);
  return { jira, store, s, seeded };
};

describe('seeding', () => {
  it('creates an epic, four chained tasks, and moves work into done and in progress', async () => {
    const { jira, seeded } = await boot();
    expect(seeded.epicKey).toBe('NW-1');
    expect(seeded.tasks).toHaveLength(4);
    const status = (k: string) => jira.issues.find((i) => i.key === k).fields.status.name;
    expect(status('NW-2')).toBe('Done');
    expect(status('NW-3')).toBe('In Progress');
    expect(status('NW-4')).toBe('To Do');
  });
  it('refuses a project that does not exist, with a clear message', async () => {
    const jira = fakeJira();
    await expect(seedDemoProject(jira.http, { projectKey: 'ZZ', accountId: 'a', today: '2026-12-22' })).rejects.toThrow(/not found/);
  });
});

describe('Member 2 on live Jira', () => {
  it("runs Member 2's dashboard engine over the seeded project", async () => {
    const { s } = await boot();
    const d = await s.daily.dashboard('NW', 30);
    expect(d.isDemoData).toBe(false);
    expect(d.outcomes[0]?.title).toBe('Customer authentication');
    expect(JSON.stringify(d)).toContain('Session handling');
  });
});

describe('Member 3 forecast reads Jira, Member 1 commitments and Member 2 contributions', () => {
  it('produces a forecast with the blocking chain as the critical path', async () => {
    const { s } = await boot();
    const f = await s.deadlines('NW');
    expect(f).toHaveLength(1);
    expect(f[0]?.projectId).toBe('NW');
    expect(f[0]?.criticalPath.join(',')).toMatch(/NW-3.*NW-4.*NW-5/);
    expect(f[0]?.approvedDeadline).toBe('2027-01-05');
  });
  it('a confirmed meeting commitment reaches the forecast engine', async () => {
    const { s } = await boot();
    const r = await s.personal.addMeeting({
      title: 'Planning', date: '2026-12-22', projectId: 'NW',
      transcript: 'Summary: Planning.\nAction: Finish session handling | assignee: Dev One | due: 2026-12-26 | priority: high',
    });
    expect(r.found).toBeGreaterThan(0);
    const stored = await s.personal.commitments();
    expect(stored[0]?.title.toLowerCase()).toContain('session handling');
    // Member 3's port receives it:
    const seen: string[] = [];
    const ports = { commitments: { commitments: async () => { const c = await s.personal.commitments(); seen.push(...c.map((x) => x.title)); return c as never; } } };
    await (await import('../src/forge/providers')).createDeadlineProvider(
      { jira: s.jira, siteUrl: SITE, getConfig: s.config.get, today: () => '2026-12-22' }, { ...ports, contributions: { contributions: (p) => s.daily.contributions(p) } }, () => NOW,
    )('NW');
    expect(seen.join(' ').toLowerCase()).toContain('session handling');
  });
});

describe('Member 1 writes to Jira only after confirmation', () => {
  it('refuses to sync an unconfirmed commitment, then creates the issue once confirmed', async () => {
    const { s, jira } = await boot();
    await s.personal.addMeeting({
      title: 'Standup', date: '2026-12-22', projectId: 'NW',
      transcript: 'Action: Write the audit log | assignee: Dev One | due: 2026-12-30 | priority: medium',
    });
    const [c] = await s.personal.commitments();
    await expect(s.personal.syncToJira(c!.commitmentId)).rejects.toThrow(/Confirm/);
    const before = jira.issues.length;
    await s.personal.confirm(c!.commitmentId, { assigneeId: 'acc-1', dueDate: '2026-12-30', priority: 'medium', projectId: 'NW' });
    const synced = await s.personal.syncToJira(c!.commitmentId);
    expect(synced.jiraIssueKey).toMatch(/^NW-\d+$/);
    expect(jira.issues.length).toBe(before + 1);
    // Syncing again finds the existing issue instead of creating a duplicate.
    await s.personal.syncToJira(c!.commitmentId);
    expect(jira.issues.length).toBe(before + 1);
  });
});

describe('Member 4 drift with a human approval step', () => {
  const REQ = '2.1 Secure sign-in\n- Users can log in with email and password\n- Users can reset a password by email\n2.2 Document upload\n- Users can upload PDF documents up to 25 MB';
  it('explains the supported format when nothing can be extracted', async () => {
    const { s } = await boot();
    await expect(s.drift.propose({ projectKey: 'NW', title: 'Brief', text: 'We would love a nice portal for everyone to enjoy.' })).rejects.toThrow(/numbered headings/);
  });
  it('will not create a baseline until a person approves', async () => {
    const { s } = await boot();
    const proposed = await s.drift.propose({ projectKey: 'NW', title: 'Client brief', text: REQ });
    expect(proposed.drafts.length).toBeGreaterThan(0);
    expect(proposed.baselineVersion).toBeNull();
    expect((await s.drift.evaluate('NW')).report).toBeNull();
  });
  it('after approval it judges every criterion against live Jira evidence, with source links', async () => {
    const { s } = await boot();
    await s.drift.propose({ projectKey: 'NW', title: 'Client brief', text: REQ });
    const approved = await s.drift.approve({ projectKey: 'NW', approver: { id: 'acc-1', displayName: 'Dev One' } });
    expect(approved.baselineVersion).toBe(1);
    const { report, evidenceSources, notConnected } = await s.drift.evaluate('NW');
    expect(report?.findings.length).toBe(approved.criteriaCount);
    expect(evidenceSources).toContain('Jira');
    expect(notConnected.join(' ')).toMatch(/Bitbucket/);
    for (const f of report!.findings) expect(f.rationale.length).toBeGreaterThan(0);
  });
  it('uses Confluence evidence when a space is configured, and captured meetings', async () => {
    const { s } = await boot();
    await s.config.put({ ...(await s.config.get('NW'))!, confluenceSpaceKey: 'NW' });
    await s.personal.addMeeting({ title: 'Client call', date: '2026-12-20', projectId: 'NW', transcript: 'Summary: The client agreed to drop password reset for phase two.' });
    await s.drift.propose({ projectKey: 'NW', title: 'Client brief', text: REQ });
    await s.drift.approve({ projectKey: 'NW', approver: { id: 'acc-1', displayName: 'Dev One' } });
    const r = await s.drift.evaluate('NW');
    expect(r.evidenceSources).toEqual(expect.arrayContaining(['Jira', 'Confluence', 'Meetings']));
  });
});
