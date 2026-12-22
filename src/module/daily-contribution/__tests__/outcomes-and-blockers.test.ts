import { describe, expect, it } from 'vitest';
import type { ContributionSnapshot, WorkItem } from '../../../shared/contracts/contribution';
import { buildDashboardData, createDashboardQuery } from '../engine';
import { createDemoSnapshot } from '../providers/mockDataProvider';
import { addDays } from '../dateUtils';

const D = '2026-12-22';

function demo(): ContributionSnapshot {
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

describe('functional outcome grouping', () => {
  it('groups work by Jira epic, parent-child link, and configured mapping', () => {
    const data = dashboard(7);
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    expect(auth.workItems.map((w) => w.key).sort()).toEqual([
      'AUTH-101',
      'AUTH-102',
      'AUTH-103',
      'AUTH-104',
      'AUTH-105',
      'AUTH-106',
    ]);
    expect(auth.mappingSummary).toContain('Jira epic AUTH-10');
    expect(auth.mappingSummary).toContain('Jira parent-child links');
    expect(auth.mappingSummary).toContain('configured outcome mappings');
    expect(auth.mappingType).toBe('configured');
  });

  it('labels work as unmapped instead of inferring relationships from similar words', () => {
    const data = dashboard(7);
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    expect(auth.workItems.some((w) => w.key === 'AUTH-301')).toBe(false);

    const checkout = data.outcomes.find((outcome) => outcome.id === 'outcome-checkout')!;
    expect(checkout.workItems.some((w) => w.key === 'CHK-201')).toBe(false);

    const unmappedAuth = data.outcomes.find((outcome) => outcome.id === 'unmapped:AUTH')!;
    expect(unmappedAuth.isUnmapped).toBe(true);
    expect(unmappedAuth.workItems.map((w) => w.key)).toEqual(['AUTH-301']);
    expect(unmappedAuth.interpretation.text).toMatch(/unmapped/i);
    expect(data.overview.unmappedWorkItemCount).toBe(3);
  });

  it('does not mark User Authentication complete while dependencies remain', () => {
    const data = dashboard(7);
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    expect(auth.progress).toEqual({ total: 6, completed: 2, inProgress: 1, pending: 1, blocked: 2 });
    expect(auth.isComplete).toBe(false);
    expect(auth.blockers.map((blocker) => blocker.workItemKey).sort()).toEqual([
      'AUTH-104',
      'AUTH-105',
    ]);
    expect(auth.unmetCriteria).toContain('Security review is complete');
    expect(auth.unmetCriteria).toContain('Frontend and backend integration is complete');
    expect(auth.interpretation.text).toContain('not yet fully deliverable');
    expect(auth.interpretation.text).toContain('Completed work:');
    expect(auth.interpretation.text).toContain('Blocked work:');
    expect(auth.interpretation.text).toContain('Pending work:');
    expect(auth.pulse).toBe('at_risk');
  });

  it('marks a fully satisfied outcome complete with the latest completion date', () => {
    const data = dashboard(7);
    const ops = data.outcomes.find((outcome) => outcome.id === 'outcome-ops')!;
    expect(ops.isComplete).toBe(true);
    expect(ops.pulse).toBe('on_track');
    expect(ops.completedAt).toBe(`${addDays(D, -2)}T16:00:00`);
    expect(ops.acceptanceCriteria.every((criterion) => criterion.satisfied)).toBe(true);
  });

  it('does not treat an epic as complete just because every child is done', () => {
    const snapshot = structuredClone(demo());
    const ops = snapshot.outcomes.find((outcome) => outcome.id === 'outcome-ops')!;
    ops.acceptanceCriteria.push({ id: 'ac-release-notes', label: 'Release notes are approved' });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    const view = data.outcomes.find((outcome) => outcome.id === 'outcome-ops')!;
    expect(view.workItems.every((w) => w.state === 'completed')).toBe(true);
    expect(view.isComplete).toBe(false);
    expect(view.unmetCriteria).toContain('Release notes are approved');
    expect(data.overview.dataGaps.some((gap) => gap.code === 'unverifiable_acceptance_criterion')).toBe(true);
  });

  it('uses only configured/relationship mappings and never keyword grouping', () => {
    const snapshot = structuredClone(demo());
    // Remove the explicit mapping for AUTH-106. It must remain unmapped even
    // though its title and labels relate to authentication.
    snapshot.outcomeMappings = (snapshot.outcomeMappings ?? []).filter(
      (mapping) => mapping.workItemKey !== 'AUTH-106',
    );
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    expect(auth.workItems.some((w) => w.key === 'AUTH-106')).toBe(false);
    const unmapped = data.outcomes.find((outcome) => outcome.id === 'unmapped:AUTH')!;
    expect(unmapped.workItems.map((w) => w.key).sort()).toEqual(['AUTH-106', 'AUTH-301']);
  });
});

describe('blocker identification', () => {
  it('identifies recorded blockers with teams, reasons, and dependency keys', () => {
    const data = dashboard(7);
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    const integration = auth.blockers.find((blocker) => blocker.workItemKey === 'AUTH-104')!;
    expect(integration.reasonSource).toBe('recorded');
    expect(integration.reason).toMatch(/OIDC redirect configuration/);
    expect(integration.waitingOnTeam).toBe('Security');
    expect(integration.waitingOnKeys).toEqual(['AUTH-103']);
    expect(integration.team).toBe('Integration');
    expect(integration.crossTeam).toBe(true);

    const qa = auth.blockers.find((blocker) => blocker.workItemKey === 'AUTH-105')!;
    expect(qa.team).toBe('QA');
    expect(qa.waitingOnTeam).toBe('Integration');
    expect(qa.crossTeam).toBe(true);
    expect(data.overview.activeBlockers).toBe(3);
    expect(data.overview.crossTeamDependencies).toHaveLength(3);
  });

  it('derives a blocker from an "is blocked by" link when no reason is recorded', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'In Progress',
          statusCategory: 'in_progress',
          team: 'Backend',
          assigneeId: 'e-1',
        }),
        item('P-2', {
          title: 'Frontend integration',
          team: 'Frontend',
          assigneeId: 'e-2',
          links: [{ type: 'is blocked by', targetKey: 'P-1' }],
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    expect(data.overview.activeBlockers).toBe(1);
    const dependency = data.overview.crossTeamDependencies[0];
    expect(dependency.workItemKey).toBe('P-2');
    expect(dependency.reasonSource).toBe('derived_from_link');
    expect(dependency.waitingOnKeys).toEqual(['P-1']);
    expect(dependency.waitingOnTeam).toBe('Backend');
    expect(dependency.crossTeam).toBe(true);
    expect(dependency.reason).toContain('P-1');
  });

  it('keeps blocked tasks visible when sibling work items are complete', () => {
    const data = dashboard(7);
    const auth = data.outcomes.find((outcome) => outcome.id === 'outcome-auth')!;
    const blockedKeys = auth.workItems
      .filter((workItem) => workItem.state === 'blocked')
      .map((workItem) => workItem.key);
    expect(blockedKeys.sort()).toEqual(['AUTH-104', 'AUTH-105']);
    expect(auth.progress.completed).toBe(2);
  });

  it('ignores a blocker recorded after the selected end date', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'To Do',
          blocked: {
            isBlocked: true,
            reason: 'Waiting for environment',
            blockedSince: `${addDays(D, -1)}T10:00:00`,
          },
        }),
      ],
    });
    const before = buildDashboardData(snapshot, createDashboardQuery(addDays(D, -2), 1));
    const after = buildDashboardData(snapshot, createDashboardQuery(D, 1));
    expect(before.overview.activeBlockers).toBe(0);
    expect(after.overview.activeBlockers).toBe(1);
  });

  it('identifies delayed open tasks as delayed responsibilities', () => {
    const snapshot = minimalSnapshot({
      workItems: [
        item('P-1', {
          status: 'In Progress',
          statusCategory: 'in_progress',
          dueDate: addDays(D, -2),
          statusHistory: [{ from: 'To Do', to: 'In Progress', at: `${addDays(D, -3)}T09:00:00` }],
        }),
      ],
    });
    const data = buildDashboardData(snapshot, createDashboardQuery(D, 7));
    const employee = data.employees.find((entry) => entry.employee.id === 'e-1')!;
    expect(employee.delayedTasks.map((task) => task.workItemKey)).toEqual(['P-1']);
  });
});
