import type { Dependency, Task } from './project';
import type { IsoDate, IsoTimestamp, RiskLevel, SourceRef } from './shared';

export type EffortBasis =
  | 'done'
  | 'contribution'
  | 'jira_remaining'
  | 'progress'
  | 'estimate'
  | 'assumed'
  | 'missing';

export interface TaskForecast {
  task: Task;
  remainingHours: number;
  effortBasis: EffortBasis;
  progressPercent: number;
  plannedPercent: number | null;
  durationDays: number;
  /** Working-day offsets from the start of `asOf`. */
  earliestStart: number;
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  /** Days this task can slip before the project's forecast finish moves. */
  slackDays: number;
  isCritical: boolean;
  forecastStart: IsoDate | null;
  forecastFinish: IsoDate | null;
  /** Working days after the planned finish. Negative means early. */
  varianceDays: number | null;
  /** Part of the variance that this task adds itself, not inherited. */
  ownSlipDays: number;
  /** What sets the start: a task it depends on, a busy person, or a blocker. */
  waitsFor: { kind: 'dependency' | 'person' | 'blocker'; id: string } | null;
}

export interface MilestoneForecast {
  milestoneId: string;
  name: string;
  committedDate: IsoDate;
  forecastDate: IsoDate | null;
  delayDays: number | null;
  taskIds: string[];
}

export interface RootCause {
  causeId: string;
  kind: 'behind_plan' | 'blocker' | 'late_start' | 'capacity';
  taskId: string;
  slipDays: number;
  summary: string;
  downstreamTaskIds: string[];
  sources: SourceRef[];
}

export interface DataIssue {
  issueId: string;
  /** "blocking" issues stop the forecast; "note" issues lower its certainty. */
  severity: 'blocking' | 'note';
  message: string;
  taskIds: string[];
}

export interface Risk {
  riskId: string;
  level: Exclude<RiskLevel, 'unknown'>;
  title: string;
  detail: string;
  taskId: string | null;
  ownerIds: string[];
  milestoneIds: string[];
  sources: SourceRef[];
}

export interface ScheduleVariance {
  actualPercent: number;
  plannedPercent: number;
  /** Actual minus planned, in percentage points. */
  points: number;
}

export interface ProjectForecast {
  projectId: string;
  generatedAt: IsoTimestamp;
  status: 'ok' | 'insufficient_data';
  baselineDeadline: IsoDate | null;
  approvedDeadline: IsoDate | null;
  proposedDeadline: IsoDate | null;
  predictedFinish: IsoDate | null;
  /** Working days needed, counting `asOf`. */
  durationDays: number | null;
  /** Working days from `asOf` up to and including the approved deadline. */
  availableDays: number | null;
  delayDays: number | null;
  /** Finish date if every person could work on all their tasks at once. */
  unlimitedCapacityFinish: IsoDate | null;
  riskLevel: RiskLevel;
  riskReason: string;
  variance: ScheduleVariance | null;
  velocity: { factor: number; sampleSize: number };
  tasks: TaskForecast[];
  /** The one chain that sets the finish date, in order. */
  criticalPath: string[];
  milestones: MilestoneForecast[];
  rootCauses: RootCause[];
  risks: Risk[];
  dataIssues: DataIssue[];
  dependencies: Dependency[];
}

/** Hypothetical changes. Applying one never touches Jira. */
export interface Scenario {
  remainingHours: Record<string, number>;
  overlapDependencyIds: string[];
  resolvedBlockerIds: string[];
  helpers: Record<string, string[]>;
  reassignTo: Record<string, string>;
  prioritisedTaskIds: string[];
}

export interface SimulationResult {
  before: ProjectForecast;
  after: ProjectForecast;
  /** Positive means earlier. Null when either forecast is unavailable. */
  recoveredDays: number | null;
  rejected: string[];
}

export interface Recommendation {
  recommendationId: string;
  kind: 'resolve_blocker' | 'overlap' | 'add_helper' | 'reassign' | 'prioritise' | 'renegotiate';
  title: string;
  rationale: string;
  /** Working days recovered when this is applied on its own. */
  recoveredDays: number;
  scenario: Scenario;
  taskIds: string[];
  sources: SourceRef[];
}

export interface RecoveryPlan {
  steps: Recommendation[];
  scenario: Scenario;
  remainingDelayDays: number;
}

export interface Alert {
  alertId: string;
  level: 'medium' | 'high' | 'critical';
  title: string;
  message: string;
  recipientIds: string[];
  taskId: string | null;
  sources: SourceRef[];
}
