/**
 * Shared source-reference types.
 *
 * Rule: no drift is reported without a source. Every requirement, criterion
 * and finding must carry a link that a reviewer can open.
 */

/** ISO-8601 timestamp string, for example "2026-11-20T09:30:00.000Z". */
export type IsoTimestamp = string;

/** Evidence source systems used by the drift detector. */
export type EvidenceSource = 'meeting' | 'jira' | 'confluence' | 'bitbucket' | 'test';

/** Link to an evidence item in its source system. */
export interface SourceRef {
  /** ID of the evidence item inside this module. */
  evidenceId: string;
  source: EvidenceSource;
  /** ID of the object in the source system (issue key, page id, commit, test id). */
  sourceId: string;
  title: string;
  /** Direct link a reviewer can open. Never empty. */
  url: string;
  /** Time the source item was recorded in its source system. */
  recordedAt: IsoTimestamp;
}

/** Where a requirement or acceptance criterion was extracted from. */
export interface DocumentationRef {
  kind: 'confluence' | 'loom' | 'jira' | 'manual';
  /** Document ID, transcript ID or issue key. "manual" for typed-in text. */
  refId: string;
  title: string;
  /** Link to the document. Null only when kind is "manual". */
  url: string | null;
  /** Time the document was recorded. For "manual" this is the entry time. */
  recordedAt: IsoTimestamp;
}
