import type { IsoTimestamp } from './source';

/** What an approval record decides. */
export type ApprovalTargetType = 'requirement' | 'criterion' | 'change';

export type ApprovalDecision = 'approved' | 'rejected';

/**
 * Human approval record.
 *
 * This is the only proof that a person approved something. Extraction tools
 * and matchers never write an approving record by themselves.
 */
export interface ApprovalRecord {
  id: string;
  projectId: string;
  targetType: ApprovalTargetType;
  /** ID of the Requirement, AcceptanceCriterion or ChangeRequest. */
  targetId: string;
  decision: ApprovalDecision;
  approver: {
    /** Atlassian account ID when available. */
    id: string;
    displayName: string;
  };
  decidedAt: IsoTimestamp;
  note?: string;
}
