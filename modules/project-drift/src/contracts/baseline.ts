import type { IsoTimestamp, SourceRef, DocumentationRef } from './source';

/**
 * One approved acceptance criterion, frozen inside a baseline version.
 *
 * The text is a snapshot. Later edits to the requirement document do not
 * change what an old baseline version promised.
 */
export interface BaselineEntry {
  criterionId: string;
  requirementId: string;
  /** Frozen criterion text at the time the version was created. */
  text: string;
  /** ID of the approving ApprovalRecord that allowed this entry into the baseline. */
  approvalId: string;
  source: DocumentationRef;
}

export type BaselineCause = 'initial' | 'approved_change';

/**
 * A version-controlled snapshot of approved commitments for one project.
 *
 * Versions are append-only. Each new version has previousVersion = the last
 * version number and contains the full set of active criteria.
 */
export interface BaselineVersion {
  projectId: string;
  /** Strictly increasing per project, starting at 1. */
  version: number;
  previousVersion: number | null;
  createdAt: IsoTimestamp;
  createdBy: string;
  cause: BaselineCause;
  /** Change request that produced this version. Required when cause is "approved_change". */
  changeRequestId: string | null;
  /** Full snapshot of all active approved criteria in this version. */
  entries: BaselineEntry[];
}

/**
 * A proposed change to an already baselined commitment.
 *
 * A change request is a proposal only. It becomes an "Approved change" only
 * when it has an approving ApprovalRecord (approvalId points to it). Without
 * that approval, matching evidence is treated as possible drift.
 */
export interface ChangeRequest {
  id: string;
  projectId: string;
  criterionId: string;
  kind: 'modify' | 'remove' | 'defer';
  /** Plain description of the change, for example "Google login postponed to phase 2". */
  description: string;
  /** New criterion text. Required when kind is "modify". */
  proposedText: string | null;
  /** Evidence item where the change was requested. */
  source: SourceRef;
  requestedBy: string | null;
  requestedAt: IsoTimestamp;
  /** ID of the approving or rejecting ApprovalRecord. Null when still undecided. */
  approvalId: string | null;
}
