import type { EvidenceSource, IsoTimestamp } from './source';

/** Structured facts an adapter can attach to an evidence item. */
export interface EvidenceMetadata {
  author?: string;
  /** Status in the source system, for example a Jira status or a PR state. */
  status?: string;
  /** Test outcome, when the source is a test run. */
  testOutcome?: 'passed' | 'failed' | 'skipped';
  /** Code area, file path or component, when known. */
  codeArea?: string;
}

/**
 * One piece of evidence collected from a source system.
 *
 * Evidence is the only input that can support, remove or negate a criterion.
 */
export interface EvidenceItem {
  id: string;
  projectId: string;
  source: EvidenceSource;
  /** ID of the object in the source system (issue key, page id, commit hash, test id). */
  sourceId: string;
  title: string;
  /** Text that the matcher and the rule engine read. */
  text: string;
  /** Direct link a reviewer can open. Never empty. */
  url: string;
  /**
   * Time the item was recorded in its source system. Earliest-origin
   * detection compares these timestamps.
   */
  recordedAt: IsoTimestamp;
  /** Time this module collected the item. */
  retrievedAt: IsoTimestamp;
  /** True when the item comes from a mock adapter. */
  isMock: boolean;
  metadata?: EvidenceMetadata;
}
