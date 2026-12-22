import type { ModuleSnapshotMap } from './models';

/**
 * Mock data so Members 1-4 can build against stable shapes before real integrations exist.
 * Project "NW" mirrors Member 4's Northwind dataset in modules/project-drift.
 */
const src = (id: string, title: string) => ({
  kind: 'manual' as const,
  sourceId: id,
  title,
  url: null,
  recordedAt: '2026-12-20T09:00:00.000Z',
});

export const MOCK: ModuleSnapshotMap = {
  'personal-execution': [
    {
      id: 'c1', projectKey: 'NW', summary: 'Finish backend authentication API', assigneeAccountId: 'demo-employee',
      dueDate: '2026-12-24', priority: 'high', status: 'confirmed', jiraIssueKey: null,
      sources: [src('m1', 'Sprint sync, 20 Dec')],
    },
    {
      id: 'c2', projectKey: 'NW', summary: 'Review release checklist', assigneeAccountId: null,
      dueDate: null, priority: 'medium', status: 'pending-confirmation', jiraIssueKey: null,
      sources: [src('m2', 'Client call, 21 Dec')],
    },
  ],
  'daily-contribution': [
    {
      projectKey: 'NW', date: '2026-12-22', completed: 5, pending: 3, blocked: 1,
      narrative: 'Frontend authentication is done; backend is 60% done and blocks integration testing.',
      sources: [src('s1', 'Jira board NW')],
    },
  ],
  'deadline-impact': [
    {
      projectKey: 'NW', committedDate: '2026-12-30', predictedDate: '2027-01-03', delayDays: 4, risk: 'high',
      criticalPath: ['NW-12', 'NW-15', 'NW-18'],
      rootCause: 'Backend authentication is behind schedule, blocking integration and security testing.',
      sources: [src('f1', 'Critical path NW')],
    },
  ],
  'project-drift': [
    {
      projectKey: 'NW', requirementId: 'REQ-4', verdict: 'drift',
      description: 'Client required SSO login; implemented password login only.',
      earliestOrigin: '2026-12-10T10:00:00.000Z',
      sources: [src('d1', 'Requirements page')],
    },
  ],
};
