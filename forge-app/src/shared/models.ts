/**
 * Shared ChronoSync data models. Every module reads and writes these shapes.
 * Rule from the project plan: every AI/derived insight must carry source references.
 */
export type IsoTimestamp = string;

export type ModuleId = 'personal-execution' | 'daily-contribution' | 'deadline-impact' | 'project-drift';

export type SourceKind = 'meeting' | 'jira' | 'confluence' | 'bitbucket' | 'loom' | 'manual';

/** Link back to where a fact came from. `url` is never empty except for manual entries. */
export interface SourceRef {
  kind: SourceKind;
  sourceId: string;
  title: string;
  url: string | null;
  recordedAt: IsoTimestamp;
}

export type Priority = 'low' | 'medium' | 'high';

/** Member 1 output. Used by Members 2, 3, 4. */
export interface Commitment {
  id: string;
  projectKey: string;
  summary: string;
  assigneeAccountId: string | null; // null = ambiguous, needs confirmation
  dueDate: string | null; // YYYY-MM-DD
  priority: Priority;
  status: 'pending-confirmation' | 'confirmed' | 'synced';
  jiraIssueKey: string | null;
  sources: SourceRef[];
}

/** Member 2 output. Used by Members 3, 4. */
export interface DailySummary {
  projectKey: string;
  date: string; // YYYY-MM-DD
  completed: number;
  pending: number;
  blocked: number;
  narrative: string;
  sources: SourceRef[];
}

/** Member 3 output. Used by Members 2, 4. */
export interface DeadlineForecast {
  projectKey: string;
  committedDate: string;
  predictedDate: string;
  delayDays: number;
  risk: 'low' | 'medium' | 'high';
  criticalPath: string[]; // Jira issue keys
  rootCause: string;
  sources: SourceRef[];
}

/** Member 4 output. Mirrors the DriftFinding in modules/project-drift. */
export interface DriftSummary {
  projectKey: string;
  requirementId: string;
  verdict: 'met' | 'missing' | 'drift' | 'unverified' | 'approved-change';
  description: string;
  earliestOrigin: IsoTimestamp | null;
  sources: SourceRef[];
}

export type Role = 'employee' | 'manager' | 'admin';

/** What every module returns to the shared shell. */
export interface ModuleSnapshotMap {
  'personal-execution': Commitment[];
  'daily-contribution': DailySummary[];
  'deadline-impact': DeadlineForecast[];
  'project-drift': DriftSummary[];
}

export const MODULE_IDS: ModuleId[] = [
  'personal-execution',
  'daily-contribution',
  'deadline-impact',
  'project-drift',
];

export const MODULE_TITLES: Record<ModuleId, string> = {
  'personal-execution': 'My Work',
  'daily-contribution': 'Daily Brief',
  'deadline-impact': 'Deadlines',
  'project-drift': 'Drift',
};
