/**
 * Shapes exchanged with the other ChronoSync modules.
 * Member 5 owns the final shared types; until those exist, these mirror what
 * each teammate has published, or what the Member 3 handoff proposes.
 */

/** Calendar date, "YYYY-MM-DD". */
export type IsoDate = string;
/** ISO-8601 timestamp. */
export type IsoTimestamp = string;

/** Same shape as `SourceRef` in Member 4's project-drift module. */
export interface SourceRef {
  evidenceId: string;
  /** 'chronosync' marks something recorded here, not in a connected product. */
  source: 'meeting' | 'jira' | 'confluence' | 'bitbucket' | 'test' | 'chronosync';
  sourceId: string;
  title: string;
  url: string;
  recordedAt: IsoTimestamp;
}

/** The fields this module reads from Member 1's `Commitment`. */
export interface Commitment {
  commitmentId: string;
  projectId: string | null;
  jiraIssueKey: string | null;
  assigneeId: string | null;
  title: string;
  description: string;
  dueDate: IsoDate | null;
  priority: 'critical' | 'high' | 'medium' | 'low' | null;
  status: 'open' | 'completed';
  sourceReference: string;
  confirmationStatus: 'pending' | 'confirmed' | 'rejected' | 'clarification';
  updatedAt: IsoTimestamp;
}

/**
 * Daily update, as the Member 3 handoff proposes it. Member 2's branch does not
 * report hours or percentages, so those stay optional.
 */
export interface Contribution {
  contributionId: string;
  projectId: string;
  employeeId: string;
  jiraIssueKey?: string;
  date: IsoDate;
  progressPercent?: number;
  completedWork: string[];
  blockers: string[];
  remainingEffortHours?: number;
  evidenceReferences: string[];
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical' | 'unknown';

/** Output for Members 2 and 4, exactly as the handoff proposes. */
export interface DeliveryForecast {
  forecastId: string;
  projectId: string;
  baselineDeadline: IsoDate;
  approvedDeadline: IsoDate;
  predictedCompletionDate: IsoDate | null;
  /** Working days late against the approved deadline. 0 when on time. */
  predictedDelayDays: number | null;
  riskLevel: RiskLevel;
  /** Issue keys in execution order. */
  criticalPath: string[];
  blockedTasks: string[];
  impactedMilestones: string[];
  rootCauses: string[];
  recommendations: string[];
  evidenceReferences: string[];
  generatedAt: IsoTimestamp;
}
