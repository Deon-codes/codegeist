/**
 * Shared data contracts for ChronoSync — Daily Contribution Intelligence (Member 2).
 * Kept under src/shared/contracts so other modules can reuse the types without
 * depending on this module's UI.
 */

export type SourceSystem =
  | 'jira'
  | 'bitbucket'
  | 'confluence'
  | 'teamwork-graph'
  | 'configuration'
  | 'demo';

export type ContributionEventType =
  | 'work_completed'
  | 'work_started'
  | 'progress_recorded'
  | 'work_blocked'
  | 'work_unblocked'
  | 'work_created'
  | 'review_recorded'
  | 'implementation_evidence';

export type StatusCategory = 'todo' | 'in_progress' | 'done';
export type WorkItemState = 'completed' | 'in_progress' | 'pending' | 'blocked';
export type Pulse = 'on_track' | 'needs_attention' | 'at_risk';
export type MappingType = 'configured' | 'epic' | 'parent' | 'unmapped';

/** Traceable source record behind a statement or contribution. */
export interface ContributionEvidence {
  sourceSystem: SourceSystem | string;
  /** Jira issue key or other source record identifier. */
  sourceRecordId: string;
  recordTitle: string;
  sourceUrl?: string;
  eventType: ContributionEventType | string;
  /** ISO-8601 timestamp of the recorded event. */
  eventTimestamp: string;
  details?: string;
}

export interface StatusTransition {
  from: string;
  to: string;
  at: string;
}

export interface ProgressRecord {
  at: string;
  summary: string;
  /** Employee who recorded the update. Defaults to the work item assignee. */
  recordedBy?: string;
  sourceSystem?: SourceSystem | string;
  sourceRecordId?: string;
  details?: string;
}

export interface WorkItemLink {
  /** Example: "is blocked by", "blocks", "relates to". */
  type: string;
  targetKey: string;
}

export interface WorkItemBlocker {
  isBlocked: boolean;
  reason?: string;
  waitingOnTeam?: string;
  blockedSince?: string;
}

/** Normalized Jira-like work item record produced by provider adapters. */
export interface WorkItem {
  key: string;
  title: string;
  projectKey: string;
  issueType: string;
  status: string;
  statusCategory?: StatusCategory;
  priority?: 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest';
  assigneeId?: string;
  team?: string;
  createdAt: string;
  updatedAt: string;
  dueDate?: string;
  resolvedAt?: string;
  /** Jira epic link (or parent epic) key. */
  epicKey?: string;
  /** Jira parent issue key, used for parent-child relationships. */
  parentKey?: string;
  labels?: string[];
  components?: string[];
  links?: WorkItemLink[];
  blocked?: WorkItemBlocker;
  statusHistory: StatusTransition[];
  progressUpdates?: ProgressRecord[];
  /** Explicit configured outcome mapping. */
  outcomeId?: string;
  sourceUrl?: string;
  worklogEvidence?: ContributionEvidence[];
  /** Implementation evidence such as a merged Bitbucket pull request. */
  implementationEvidence?: ContributionEvidence[];
  dataGaps?: string[];
}

export interface Employee {
  id: string;
  name: string;
  team: string;
  department: string;
  email?: string;
}

export interface Project {
  key: string;
  name: string;
  description?: string;
  targetDate?: string;
}

export interface TeamDefinition {
  name: string;
  department: string;
}

export interface OutcomeRequirement {
  id: string;
  label: string;
  /** When linked, the criterion is satisfied only when this work item is completed. */
  workItemKey?: string;
}

export interface OutcomeDefinition {
  id: string;
  title: string;
  description?: string;
  projectKey: string;
  /** Jira epic key that groups related work items into this outcome. */
  epicKey?: string;
  targetDate?: string;
  /** Explicitly configured member work items (documented relationship). */
  workItemKeys?: string[];
  acceptanceCriteria: OutcomeRequirement[];
  requiredTeams?: string[];
}

export interface ExplicitOutcomeMapping {
  workItemKey: string;
  outcomeId: string;
  reason: string;
  source: string;
}

export interface DataGap {
  code: string;
  message: string;
  relatedRecords?: string[];
}

/** Raw snapshot returned by a data provider (demo or live Jira adapter). */
export interface ContributionSnapshot {
  source: SourceSystem | string;
  sourceBaseUrl?: string;
  generatedAt: string;
  referenceDate: string;
  isDemoData: boolean;
  dataCompleteness: {
    complete: boolean;
    warnings: DataGap[];
  };
  employees: Employee[];
  projects: Project[];
  teams: TeamDefinition[];
  outcomes: OutcomeDefinition[];
  workItems: WorkItem[];
  outcomeMappings?: ExplicitOutcomeMapping[];
  integrationNotes?: string[];
}

/* ----------------------------- Derived ----------------------------- */

export interface IdentifiedBlocker {
  workItemKey: string;
  title: string;
  projectKey: string;
  team?: string;
  reason: string;
  reasonSource: 'recorded' | 'derived_from_link';
  waitingOnTeam?: string;
  waitingOnKeys: string[];
  blockedSince?: string;
  crossTeam: boolean;
  evidence: ContributionEvidence[];
}

/** Normalized work item with its state reconstructed as of a date. */
export interface NormalizedWorkItem {
  item: WorkItem;
  employee?: Employee;
  existsAsOf: boolean;
  statusAsOf: string;
  categoryAsOf: StatusCategory;
  stateAsOf: WorkItemState;
  completionAt?: string;
  blocker?: IdentifiedBlocker;
  isDelayed: boolean;
  evidence: ContributionEvidence[];
  dataGaps: DataGap[];
}

/** A recorded contribution event. Never generated from assignment alone. */
export interface ContributionEvent {
  id: string;
  type: 'work_completed' | 'work_started' | 'progress_recorded';
  timestamp: string;
  employeeId?: string;
  employeeName?: string;
  team?: string;
  projectKey: string;
  workItemKey: string;
  workItemTitle: string;
  workItemStateAtEnd: WorkItemState;
  summary: string;
  meaningful: boolean;
  evidence: ContributionEvidence;
  relatedEvidence: ContributionEvidence[];
  outcomeId?: string;
}

export interface OutcomeWorkItemView {
  key: string;
  title: string;
  projectKey: string;
  issueType: string;
  team?: string;
  assigneeName?: string;
  status: string;
  state: WorkItemState;
  dueDate?: string;
  completionAt?: string;
  isDelayed: boolean;
  blocker?: IdentifiedBlocker;
  evidence: ContributionEvidence[];
  sourceUrl?: string;
}

export interface AcceptanceCriterionView {
  id: string;
  label: string;
  workItemKey?: string;
  satisfied: boolean;
  detail: string;
}

export interface FunctionalOutcomeView {
  id: string;
  title: string;
  description?: string;
  projectKey: string;
  projectName: string;
  epicKey?: string;
  targetDate?: string;
  mappingType: MappingType;
  mappingSummary: string;
  isUnmapped: boolean;
  workItems: OutcomeWorkItemView[];
  progress: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    blocked: number;
  };
  acceptanceCriteria: AcceptanceCriterionView[];
  unmetCriteria: string[];
  blockers: IdentifiedBlocker[];
  isComplete: boolean;
  pulse: Pulse;
  pulseExplanation: string;
  interpretation: {
    text: string;
    facts: string[];
    inferred: string[];
  };
  facts: string[];
  inferredRisks: string[];
  evidence: ContributionEvidence[];
  eventsInPeriod: ContributionEvent[];
  advancedInPeriod: boolean;
  completedAt?: string;
  teamsInvolved: string[];
  teamsWithIncompleteWork: string[];
}

export interface EmployeeBlockedTask {
  workItemKey: string;
  title: string;
  projectKey: string;
  reason: string;
  reasonSource: 'recorded' | 'derived_from_link';
  waitingOnTeam?: string;
  waitingOnKeys: string[];
  blockedSince?: string;
  evidence: ContributionEvidence[];
}

export interface EmployeeDelayedTask {
  workItemKey: string;
  title: string;
  projectKey: string;
  dueDate: string;
  status: string;
  evidence: ContributionEvidence[];
}

export interface EmployeeOutcomeContribution {
  outcomeId: string;
  title: string;
  projectKey: string;
  roles: Array<'completed' | 'progress' | 'blocked' | 'pending'>;
  workItemKeys: string[];
}

export interface EmployeePendingResponsibility {
  workItemKey: string;
  title: string;
  projectKey: string;
  state: WorkItemState;
  status: string;
  dueDate?: string;
  evidence: ContributionEvidence[];
  note?: string;
}

export interface EmployeeContributionSummary {
  employee: Employee;
  completed: ContributionEvent[];
  progress: ContributionEvent[];
  blockedTasks: EmployeeBlockedTask[];
  delayedTasks: EmployeeDelayedTask[];
  outcomes: EmployeeOutcomeContribution[];
  pendingResponsibilities: EmployeePendingResponsibility[];
  evidenceCount: number;
  hasRecordedActivity: boolean;
  note?: string;
}

export interface CrossTeamDependency {
  workItemKey: string;
  title: string;
  projectKey: string;
  team?: string;
  waitingOnTeam?: string;
  waitingOnKeys: string[];
  reason: string;
  reasonSource: 'recorded' | 'derived_from_link';
  blockedSince?: string;
  crossTeam: boolean;
  evidence: ContributionEvidence[];
}

export interface CrossProjectWork {
  employeeId: string;
  employeeName: string;
  team: string;
  projects: Array<{ projectKey: string; projectName: string; openItemKeys: string[] }>;
  openItemKeys: string[];
}

export interface OutcomeSummaryRef {
  id: string;
  title: string;
  projectKey: string;
  isComplete: boolean;
  pulse: Pulse;
  isUnmapped: boolean;
  total: number;
  completed: number;
  open: number;
  blocked: number;
}

export interface ProjectContributionSummary {
  project: Project;
  totalWorkItems: number;
  completedInPeriod: number;
  openWorkItems: number;
  inProgressWork: number;
  pendingWork: number;
  blockedWork: number;
  outcomesAdvanced: number;
  completedOutcomes: number;
  incompleteOutcomes: number;
  outcomeSummaries: OutcomeSummaryRef[];
  blockedDependencies: CrossTeamDependency[];
  teamsInvolvedInIncompleteOutcomes: string[];
  pulse: Pulse;
  pulseExplanation: string;
  facts: string[];
  inferredRisks: string[];
}

export interface TeamOutcomeRef {
  outcomeId: string;
  title: string;
  projectKey: string;
  roles: Array<'completed' | 'progress' | 'blocked' | 'pending'>;
  workItemKeys: string[];
}

export interface TeamContributionSummary {
  team: string;
  department: string;
  totalWorkItems: number;
  completedInPeriod: number;
  openWorkItems: number;
  blockedWork: number;
  outcomesAdvanced: number;
  outcomes: TeamOutcomeRef[];
  incompleteOutcomesWithOpenWork: Array<{ outcomeId: string; title: string; openItemKeys: string[] }>;
  pulse: Pulse;
  pulseExplanation: string;
  workloadNote: string;
}

export interface LeadershipOverview {
  period: { startDate: string; endDate: string };
  totalCompleted: number;
  outcomesAdvanced: number;
  activeBlockers: number;
  pendingWork: number;
  inProgressWork: number;
  blockedWork: number;
  projectsNeedingAttention: ProjectContributionSummary[];
  crossTeamDependencies: CrossTeamDependency[];
  crossProjectWork: CrossProjectWork[];
  pulse: Pulse;
  pulseExplanation: string;
  confirmedFacts: string[];
  inferredRisks: string[];
  unmappedWorkItemCount: number;
  dataGaps: DataGap[];
  isDemoData: boolean;
  dataSourceLabel: string;
}

export interface BriefItem {
  text: string;
  kind: 'confirmed' | 'inferred';
  evidence: ContributionEvidence[];
  outcomeId?: string;
  projectKey?: string;
}

export interface DailyLeadershipBrief {
  date: string;
  pulse: Pulse;
  pulseExplanation: string;
  achieved: BriefItem[];
  remaining: BriefItem[];
  blocked: BriefItem[];
  needsAttention: BriefItem[];
  facts: string[];
  inferredRisks: string[];
  isEmptyDay: boolean;
}

export interface DashboardQuery {
  /** Inclusive start date (YYYY-MM-DD) of the aggregation period. */
  startDate: string;
  /** Inclusive end date (YYYY-MM-DD). Also the selected day for the daily brief. */
  endDate: string;
  projectKey?: string;
  team?: string;
  employeeId?: string;
}

export interface DashboardData {
  query: DashboardQuery;
  range: { startDate: string; endDate: string; label: string };
  source: {
    id: string;
    label: string;
    isDemoData: boolean;
    generatedAt: string;
    referenceDate: string;
  };
  overview: LeadershipOverview;
  outcomes: FunctionalOutcomeView[];
  employees: EmployeeContributionSummary[];
  projects: ProjectContributionSummary[];
  teams: TeamContributionSummary[];
  brief: DailyLeadershipBrief;
  snapshotWarnings: DataGap[];
  isDemoData: boolean;
}

/** Data provider abstraction: demo data, live Jira, or future integrations. */
export interface ContributionDataProvider {
  readonly id: string;
  readonly label: string;
  readonly isDemoData: boolean;
  loadSnapshot(referenceDate?: string): Promise<ContributionSnapshot>;
}
