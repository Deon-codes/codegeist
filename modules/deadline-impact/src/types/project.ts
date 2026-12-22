import type { Commitment, Contribution, IsoDate, IsoTimestamp, SourceRef } from './shared';

/** Engine input. This is the `Task` contract the handoff was missing. */
export interface Task {
  taskId: string;
  key: string;
  title: string;
  /** Deferred work is left out of the forecast and reported as a data note. */
  status: 'todo' | 'in_progress' | 'done' | 'deferred';
  /** People doing the work. More than one means they share it. */
  assigneeIds: string[];
  team: string;
  estimateHours: number | null;
  /** Remaining hours reported in Jira. Null when nobody has reported any. */
  remainingHours: number | null;
  /** Hours logged so far. */
  spentHours: number | null;
  progressPercent: number | null;
  plannedStart: IsoDate | null;
  plannedFinish: IsoDate | null;
  actualStart: IsoDate | null;
  actualFinish: IsoDate | null;
  updatedAt: IsoTimestamp;
  source: SourceRef;
}

export interface Dependency {
  dependencyId: string;
  /** Must finish first. */
  from: string;
  to: string;
  /** Only a "soft" (preferred order) dependency may be overlapped. */
  type: 'hard' | 'soft';
  reason: string;
  source: SourceRef;
}

export interface Blocker {
  blockerId: string;
  taskId: string;
  description: string;
  ownerName: string;
  /** Date work can resume. Null when nobody has given one. */
  expectedResolution: IsoDate | null;
  resolved: boolean;
  source: SourceRef;
}

export interface Person {
  personId: string;
  name: string;
  team: string;
  hoursPerDay: number;
}

export interface Milestone {
  milestoneId: string;
  name: string;
  committedDate: IsoDate;
  taskIds: string[];
}

export interface DeadlineRecord {
  date: IsoDate;
  recordedAt: IsoTimestamp;
  /** Unapproved proposals are shown but never move the deadline. */
  approved: boolean;
  approvedBy: string | null;
  reason: string;
  source: SourceRef;
}

export interface WorkCalendar {
  /** 0 = Sunday ... 6 = Saturday. */
  workingWeekdays: number[];
  holidays: IsoDate[];
}

/** Everything the engine needs for one project at one point in time. */
export interface ProjectSnapshot {
  projectId: string;
  key: string;
  name: string;
  client: string;
  managerId: string;
  /** The forecast treats this whole day as still available. */
  asOf: IsoDate;
  isDemo: boolean;
  calendar: WorkCalendar;
  people: Person[];
  tasks: Task[];
  dependencies: Dependency[];
  blockers: Blocker[];
  milestones: Milestone[];
  /** First approved record is the baseline; the latest approved one applies. */
  deadlines: DeadlineRecord[];
  commitments: Commitment[];
  contributions: Contribution[];
}
