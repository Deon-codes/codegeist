import { describe, expect, it } from 'vitest';
import type { ContributionSnapshot, WorkItem } from '../../../shared/contracts/contribution';
import { buildDashboardData, createDashboardQuery } from '../engine';
import { createDemoSnapshot } from '../providers/mockDataProvider';
import { addDays } from '../dateUtils';

const D = '2026-12-22';

function demo() {
  return createDemoSnapshot(D);
}

function dashboard(periodDays = 7, filters: Record<string, string> = {}) {
  return buildDashboardData(demo(), createDashboardQuery(D, periodDays, filters));
}

function minimalSnapshot(overrides: Partial<ContributionSnapshot>): ContributionSnapshot {
  return {
    source: 'jira',
    generatedAt: `${D}T08:00:00`,
    referenceDate: D,
    isDemoData: false,
    dataCompleteness: { complete: true, warnings: [] },
    employees: [
      { id: 'e-1', name: 'Alex Doe', team: 'Backend', department: 'Engineering' },
      { id: 'e-2', name: 'Sam Lee', team: 'Frontend', department: 'Engineering' },
    ],
    projects: [{ key: 'P', name: 'Project P' }],
    teams: [
      { name: 'Backend', department: 'Engineering' },
      { name: 'Frontend', department: 'Engineering' },
    ],
    outcomes: [],
    workItems: [],
    ...overrides,
  };
}

function item(key: string, overrides: Partial<WorkItem>): WorkItem {
  return {
    key,
    title: `Work item ${key}`,
    projectKey: 'P',
    issueType: 'Task',
    status: 'To Do',
    assigneeId: 'e-1',
    team: 'Backend',
    createdAt: `${addDays(D, -10)}T09:00:00`,
    updatedAt: `${addDays(D, -1)}T09:00:00`,
    statusHistory: [],
    ...overrides,
  };
}

describe('date-range aggregation', () => {
  it('counts only work completed inside the selected period', () => {
    const oneDay = dashboard(1);
    const sevenDays = dashboard(7);

    expect(oneDay.overview.totalCompleted).toBe(1);
    expect(oneDay.overview.period).toEqual({ startDate: D, endDate: D });
    expect(sevenDays.overview.totalCompleted).toBe(8);
    expect(sevenDays.overview.period).toEqual({ startDate: addDays(D, -6), endDate: D });
  });

  it('does not count a Done item completed before the period', () => {
    const oneDay = dashboard(1);
    const completedKeys = oneDay.employees.flatMap((employee) =>
      employee.completed.map((event) => event.workItemKey),
    );
    expect(completedKeys).toEqual(['AUTH-201']);
  });

  it('reconstructs item states as of the selected end date', () => {
    const earlier = buildDashboardData(demo(), createDashboardQuery(addDays(D, -5), 1));
    const authOutcome = earlier.outcomes.find((outcome) => outcome.id === 'outcome-auth');
    expect(authOutcome).toBeDefined();
    const ui = authOutcome!.workItems.find((w) => w.key === 'AUTH-101');
    const api = authOutcome!.workItems.find((w) => w.key === 'AUTH-102');
    expect(ui?.state).toBe('completed');
    expect(api?.state).toBe('in_progress');
    expect(earlier.overview.totalCompleted).toBe(1);
  });

  it('applies project, team, and employee filters consistently', () => {
    const authOnly = dashboard(7, { projectKey: 'AUTH' });
    expect(authOnly.projects.map((project) => project.project.key)).toEqual(['AUTH']);
    expect(authOnly.overview.totalCompleted).toBe(3);
    expect(authOnly.employees.map((entry) => entry.employee.name)).toEqual([
      'Aisha Khan',
      'Daniel Okafor',
      'Lucas Silva',
      'Mei Tanaka',
      'Priya Nair',
    ]);

    const qaOnly = dashboard(7, { team: 'QA' });
    expect(qaOnly.employees.map((entry) => entry.employee.name)).toEqual([
      'Aisha Khan',
      'Grace Liu',
    ]);
    expect(qaOnly.overview.totalCompleted).toBe(1);
    expect(qaOnly.overview.activeBlockers).toBe(1);
    expect(qaOnly.overview.crossTeamDependencies.map((dep) => dep.workItemKey)).toEqual([
      'AUTH-105',
    ]);

    const danielOnly = dashboard(7, { employeeId: 'e-daniel' });
    expect(danielOnly.employees).toHaveLength(1);
    expect(danielOnly.overview.totalCompleted).toBe(2);
    expect(danielOnly.overview.unmappedWorkItemCount).toBe(1);
    expect(danielOnly.outcomes.some((outcome) => outcome.isUnmapped)).toBe(true);
  });

  it('keeps a complete outcome complete in a period where no work finished', () => {
    const ops = dashboard(1, { projectKey: 'OPS' });
    expect(ops.overview.totalCompleted).toBe(0);
    expect(ops.projects[0].completedOutcomes).toBe(1);
    expect(ops.projects[0].pulse).toBe('on_track');
  });

  it('finds shared attention across projects from open assignments', () => {
    const data = dashboard(7);
    expect(data.overview.crossProjectWork.map((entry) => entry.employeeName)).toEqual([
      'Aisha Khan',
      'Lucas Silva',
    ]);
  });
});

describe('completed-task detection and progress evidence', () => {
  it('does not count a Done item that has no completion evidence', () => {
    const snapshot = minimalSnapshot({
      outcomes: [
        {
          id: 'o-1',
          title: 'Done without evidence',
          projectKey: 'P',
          acceptanceCriteria: [{ id: 'ac-1', label: 'Item is done', workItemKey: 'P-1' }],
        },
      ],
      workItems: [
        item('P-1', {
          status: 'Done',
          statusCategory: 'done',
          statusHistory: [],
          resolvedAt: undefined,
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    expect(data.overview.totalCompleted).toBe(0);
    expect(data.brief.achieved).toHaveLength(0);
    expect(data.overview.dataGaps.some((gap) => gap.code === 'unknown_completion_date')).toBe(true);
  });

  it('does not treat assignment alone as progress', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'In Progress',
          statusCategory: 'in_progress',
          statusHistory: [],
          progressUpdates: [],
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    const employee = data.employees.find((entry) => entry.employee.id === 'e-1');
    expect(employee?.completed).toHaveLength(0);
    expect(employee?.progress).toHaveLength(0);
    expect(employee?.hasRecordedActivity).toBe(false);
    expect(employee?.note).toMatch(/Assignment alone is not treated as progress/);
    expect(employee?.pendingResponsibilities[0].note).toMatch(/no recorded progress/);
  });

  it('uses a Done transition inside the period as completion evidence', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'Done',
          statusCategory: 'done',
          resolvedAt: `${D}T12:00:00`,
          statusHistory: [
            { from: 'To Do', to: 'In Progress', at: `${addDays(D, -3)}T09:00:00` },
            { from: 'In Progress', to: 'Done', at: `${D}T12:00:00` },
          ],
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 1));
    expect(data.overview.totalCompleted).toBe(1);
    const event = data.employees[0].completed[0];
    expect(event.workItemKey).toBe('P-1');
    expect(event.evidence.sourceRecordId).toBe('P-1');
    expect(event.evidence.eventTimestamp).toBe(`${D}T12:00:00`);
  });

  it('records progress only from recorded transitions or progress updates', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'In Progress',
          statusCategory: 'in_progress',
          statusHistory: [{ from: 'To Do', to: 'In Progress', at: `${D}T09:00:00` }],
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 1));
    expect(data.employees[0].progress).toHaveLength(1);
    expect(data.employees[0].progress[0].type).toBe('work_started');
  });
});
