/**
 * Public API for ChronoSync — Daily Contribution Intelligence (Member 2).
 *
 * Member 3, Member 4, and Member 5 can import from this module without
 * depending on the dashboard UI.
 */
export type * from '../../shared/contracts/contribution';
export { createDashboardQuery, buildDashboardData } from './engine';
export { normalizeSnapshot, buildContributionEvents, categorizeStatus } from './normalize';
export { buildOutcomeViews, assignWorkItemsToOutcomes } from './outcomes';
export {
  buildEmployeeSummaries,
  buildProjectSummaries,
  buildTeamSummaries,
} from './aggregate';
export { buildLeadershipOverview } from './overview';
export { buildDailyLeadershipBrief } from './insights';
export { createDemoSnapshot, demoDataProvider } from './providers/mockDataProvider';
export {
  createLiveJiraProvider,
  IntegrationUnavailableError,
  LIVE_JIRA_UNAVAILABLE_MESSAGE,
} from './providers/liveJiraProvider';
export type { JiraIssueSource } from './providers/liveJiraProvider';
export { extractDailyProgressSummary, extractOutcomeEvidence } from './digests';
export type { DailyProgressDigest, OutcomeEvidenceDigest } from './digests';
export { addDays, todayKey, toDateKey, formatDisplayDate } from './dateUtils';
