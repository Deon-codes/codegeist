import type {
  DashboardQuery,
  NormalizedWorkItem,
  WorkItemState,
} from '../../shared/contracts/contribution';

export function teamOf(entry: NormalizedWorkItem): string | undefined {
  return entry.item.team ?? entry.employee?.team;
}

export function assigneeNameOf(entry: NormalizedWorkItem): string | undefined {
  return entry.employee?.name;
}

/**
 * Filter semantics:
 * - projectKey limits work items to one project.
 * - team limits work items owned by that team.
 * - employeeId limits work items assigned to that employee.
 * Outcomes are included when at least one member work item matches the scope.
 */
export function matchesScope(entry: NormalizedWorkItem, query: DashboardQuery): boolean {
  if (query.projectKey && entry.item.projectKey !== query.projectKey) return false;
  if (query.team && teamOf(entry) !== query.team) return false;
  if (query.employeeId && entry.item.assigneeId !== query.employeeId) return false;
  return true;
}

export function stateLabel(state: WorkItemState): string {
  switch (state) {
    case 'completed':
      return 'completed';
    case 'in_progress':
      return 'in progress';
    case 'pending':
      return 'pending';
    case 'blocked':
      return 'blocked';
  }
}

export function pulseLabel(pulse: 'on_track' | 'needs_attention' | 'at_risk'): string {
  switch (pulse) {
    case 'on_track':
      return 'On track';
    case 'needs_attention':
      return 'Needs attention';
    case 'at_risk':
      return 'At risk';
  }
}
