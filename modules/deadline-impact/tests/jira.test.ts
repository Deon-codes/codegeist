import { describe, expect, it } from 'vitest';
import { mapDueDateChanges, mapJiraDependencies, mapJiraTask, type JiraIssue } from '../src/adapters/jira';
import type { CommitmentPort } from '../src/adapters/ports';

const config = { siteUrl: 'https://example.atlassian.net/', startDateField: 'customfield_1', deferredStatuses: ['Postponed'], softLinkTypes: ['Prefers after'] };
const issue = (key: string, fields: Partial<JiraIssue['fields']> = {}, category = 'new', name = 'To Do'): JiraIssue => ({
  id: `id-${key}`, key, fields: { summary: key, status: { name, statusCategory: { key: category } }, updated: '2026-01-02T10:00:00.000+0000', ...fields },
});

describe('Jira mapping', () => {
  it('maps status, people, dates and hours', () => {
    const t = mapJiraTask(issue('A-1', { assignee: { accountId: 'x', displayName: 'X' }, duedate: '2026-01-09', customfield_1: '2026-01-05', timetracking: { originalEstimateSeconds: 28800, remainingEstimateSeconds: 14400, timeSpentSeconds: 18000 } }, 'indeterminate', 'In Review'), config);
    expect(t).toMatchObject({ status: 'in_progress', assigneeIds: ['x'], plannedStart: '2026-01-05', plannedFinish: '2026-01-09', estimateHours: 8, remainingHours: 4, spentHours: 5 });
    expect(t.source.url).toBe('https://example.atlassian.net/browse/A-1');
  });
  it('treats an untouched remaining estimate as an estimate', () => {
    expect(mapJiraTask(issue('A-1', { timetracking: { originalEstimateSeconds: 28800, remainingEstimateSeconds: 28800 } }), config).remainingHours).toBeNull();
  });
  it('separates deferred work from finished work', () => {
    expect(mapJiraTask(issue('A-1', {}, 'done', 'Postponed'), config).status).toBe('deferred');
    expect(mapJiraTask(issue('A-1', { resolutiondate: '2026-01-08T09:00:00.000+0000' }, 'done', 'Done'), config)).toMatchObject({ status: 'done', actualFinish: '2026-01-08' });
  });
  it('reads each link once and in the right direction', () => {
    const a = issue('A-1', { issuelinks: [{ id: '9', type: { name: 'Blocks' }, outwardIssue: { id: 'id-A-2', key: 'A-2' } }] });
    const b = issue('A-2', { issuelinks: [{ id: '9', type: { name: 'Blocks' }, inwardIssue: { id: 'id-A-1', key: 'A-1' } }, { id: '10', type: { name: 'Relates' }, inwardIssue: { id: 'id-A-1', key: 'A-1' } }] });
    expect(mapJiraDependencies([a, b], config)).toMatchObject([{ from: 'id-A-1', to: 'id-A-2', type: 'hard' }]);
  });
  it('records due-date edits as unapproved', () => {
    const changed: JiraIssue = { ...issue('A-1'), changelog: { histories: [{ id: '1', created: '2026-01-03T00:00:00.000+0000', items: [{ field: 'duedate', to: '2026-02-01' }, { field: 'status', to: '3' }] }] } };
    expect(mapDueDateChanges(changed, config)).toMatchObject([{ date: '2026-02-01', approved: false }]);
  });
});

it("accepts Member 1's published commitment shape", () => {
  // Copied from Commitment in modules/personal-execution/src/index.d.ts (branch member1).
  type Member1Commitment = {
    commitmentId: string; projectId: string | null; jiraIssueKey: string | null; assigneeId: string | null; title: string; description: string; dueDate: string | null; priority: 'critical' | 'high' | 'medium' | 'low' | null; status: 'open' | 'completed'; meetingId: string; sourceReference: string; createdAt: string; updatedAt: string; confirmationStatus: 'pending' | 'confirmed' | 'rejected' | 'clarification'; conflictFlags: string[]; history: unknown[];
  };
  const port: CommitmentPort = { commitments: async (): Promise<Member1Commitment[]> => [] };
  expect(port).toBeDefined();
});
