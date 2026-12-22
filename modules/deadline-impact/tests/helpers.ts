import type { Dependency, ProjectSnapshot, Task } from '../src/types/project';
import type { SourceRef } from '../src/types/shared';

export const source = (id: string): SourceRef => ({
  evidenceId: id, source: 'jira', sourceId: id, title: id, url: `https://example.atlassian.net/browse/${id}`, recordedAt: '2026-01-01T00:00:00.000Z',
});

export const task = (key: string, days: number | null, extra: Partial<Task> = {}): Task => ({
  taskId: key, key, title: key, status: 'todo', assigneeIds: [], team: 'Dev', estimateHours: days === null ? null : days * 8,
  remainingHours: null, spentHours: null, progressPercent: null, plannedStart: null, plannedFinish: null,
  actualStart: null, actualFinish: null, updatedAt: '2026-01-01T00:00:00.000Z', source: source(key), ...extra,
});

export const dep = (from: string, to: string, type: Dependency['type'] = 'hard'): Dependency => ({
  dependencyId: `${from}->${to}`, from, to, type, reason: `${from} then ${to}`, source: source(to),
});

/** As of Monday 5 Jan 2026, due Friday 16 Jan: 10 working days available. */
export const snapshot = (extra: Partial<ProjectSnapshot> = {}): ProjectSnapshot => ({
  projectId: 'P', key: 'P', name: 'Project', client: 'Client', managerId: 'pm', asOf: '2026-01-05', isDemo: true,
  calendar: { workingWeekdays: [1, 2, 3, 4, 5], holidays: [] },
  people: ['ann', 'bob'].map((id) => ({ personId: id, name: id, team: 'Dev', hoursPerDay: 8 })),
  tasks: [], dependencies: [], blockers: [], milestones: [], commitments: [], contributions: [],
  deadlines: [{ date: '2026-01-16', recordedAt: '2025-12-01T00:00:00.000Z', approved: true, approvedBy: 'client', reason: 'Contract', source: source('SOW') }],
  ...extra,
});
