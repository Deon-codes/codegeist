/**
 * ChronoSync shared models.
 *
 * Single source of truth: these are re-exported (type-only, no copies) from the
 * modules that own them, so a change in a module is a compile error here
 * instead of silent drift. Member 5 adds only what no module owns:
 * module ids, roles and the snapshot map.
 */
export type {
  Commitment, Contribution, DeliveryForecast, IsoDate, IsoTimestamp, RiskLevel, SourceRef,
} from '../../../modules/deadline-impact/src/types/shared';
export type {
  Blocker, DeadlineRecord, Dependency, Milestone, Person, ProjectSnapshot, Task, WorkCalendar,
} from '../../../modules/deadline-impact/src/types/project';
export type {
  AlertPort, CommitmentPort, ContributionPort, ProjectDataPort, SnapshotSource,
} from '../../../modules/deadline-impact/src/adapters/ports';
export type { JiraIssue, JiraMappingConfig } from '../../../modules/deadline-impact/src/adapters/jira';
export type { DriftFinding, DriftReport, Verdict } from '../../../modules/project-drift/src/index';

import type { Commitment, Contribution, DeliveryForecast } from '../../../modules/deadline-impact/src/types/shared';
import type { DriftFinding } from '../../../modules/project-drift/src/index';

export type ModuleId = 'personal-execution' | 'daily-contribution' | 'deadline-impact' | 'project-drift';

export type Role = 'employee' | 'manager' | 'admin';

/** What each module hands to the shared shell (and to the other modules). */
export interface ModuleSnapshotMap {
  'personal-execution': Commitment[]; // Member 1
  'daily-contribution': Contribution[]; // Member 2
  'deadline-impact': DeliveryForecast[]; // Member 3
  'project-drift': DriftFinding[]; // Member 4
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

/** Per-project settings that Jira cannot supply. Stored in Forge KVS, edited by managers. */
export interface ProjectConfig {
  projectKey: string;
  client: string;
  managerAccountId: string;
  milestones: { milestoneId: string; name: string; committedDate: string; taskKeys: string[] }[];
  /** First approved record is the baseline; the latest approved one applies. */
  deadlines: { date: string; recordedAt: string; approved: boolean; approvedBy: string | null; reason: string; sourceUrl: string }[];
  /** Site-specific Jira settings passed to Member 3's mappers. */
  startDateField?: string;
  deferredStatuses?: string[];
  softLinkTypes?: string[];
}
