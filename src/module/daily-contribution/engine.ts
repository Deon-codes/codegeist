import type {
  ContributionSnapshot,
  DashboardData,
  DashboardQuery,
} from '../../shared/contracts/contribution';
import { addDays, formatDisplayDate } from './dateUtils';
import {
  buildContributionEvents,
  dedupeGaps,
  normalizeSnapshot,
} from './normalize';
import { buildOutcomeViews } from './outcomes';
import {
  buildEmployeeSummaries,
  buildProjectSummaries,
  buildTeamSummaries,
} from './aggregate';
import { buildLeadershipOverview } from './overview';
import { buildDailyLeadershipBrief } from './insights';

/**
 * Create a dashboard query from a selected day and a period length.
 * The period ends on endDate and includes it.
 */
export function createDashboardQuery(
  endDate: string,
  periodDays: number,
  filters: { projectKey?: string; team?: string; employeeId?: string } = {},
): DashboardQuery {
  const safePeriod = Number.isFinite(periodDays)
    ? Math.max(1, Math.min(366, Math.floor(periodDays)))
    : 1;
  const clean = (value?: string): string | undefined =>
    value && value !== 'all' ? value : undefined;
  return {
    startDate: addDays(endDate, -(safePeriod - 1)),
    endDate,
    projectKey: clean(filters.projectKey),
    team: clean(filters.team),
    employeeId: clean(filters.employeeId),
  };
}

/**
 * Main orchestration entry point for the module:
 * 1. normalize snapshot as of the selected end date,
 * 2. build contribution events,
 * 3. group work items into functional outcomes,
 * 4. aggregate employees, projects, teams, and leadership overview,
 * 5. generate the daily leadership brief.
 */
export function buildDashboardData(
  snapshot: ContributionSnapshot,
  query: DashboardQuery,
): DashboardData {
  const model = normalizeSnapshot(snapshot, query.endDate);
  const events = buildContributionEvents(model);
  const {
    outcomes,
    mapping,
    dataGaps: outcomeGaps,
  } = buildOutcomeViews({ snapshot, model, events, query });
  const dataGaps = dedupeGaps([...model.gaps, ...outcomeGaps]);

  const employees = buildEmployeeSummaries({ snapshot, model, events, outcomes, query });
  const projects = buildProjectSummaries({ snapshot, model, events, outcomes, query });
  const teams = buildTeamSummaries({ snapshot, model, events, outcomes, query });
  const overview = buildLeadershipOverview({
    snapshot,
    model,
    events,
    outcomes,
    projects,
    query,
    mapping,
    dataGaps,
  });
  const brief = buildDailyLeadershipBrief({
    snapshot,
    model,
    events,
    outcomes,
    overview,
    query,
    mapping,
  });

  return {
    query,
    range: {
      startDate: query.startDate,
      endDate: query.endDate,
      label: `${formatDisplayDate(query.startDate)} – ${formatDisplayDate(query.endDate)}`,
    },
    source: {
      id: String(snapshot.source),
      label: snapshot.isDemoData ? 'Demo Data' : 'Live Jira',
      isDemoData: snapshot.isDemoData,
      generatedAt: snapshot.generatedAt,
      referenceDate: snapshot.referenceDate,
    },
    overview,
    outcomes,
    employees,
    projects,
    teams,
    brief,
    snapshotWarnings: snapshot.dataCompleteness?.warnings ?? [],
    isDemoData: snapshot.isDemoData,
  };
}
