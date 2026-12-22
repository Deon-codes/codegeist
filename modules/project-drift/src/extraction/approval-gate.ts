import type { ApprovalRecord, ApprovalTargetType } from '../contracts/approval';
import type { AcceptanceCriterion, RequirementDraft } from '../contracts/requirement';
import type { IsoTimestamp } from '../contracts/source';

/**
 * Latest human decision for one target. If a person approved and later
 * rejected the same target, the later decision counts.
 */
export function latestDecision(
  approvals: readonly ApprovalRecord[],
  targetType: ApprovalTargetType,
  targetId: string,
): ApprovalRecord | null {
  const matches = approvals
    .filter((a) => a.targetType === targetType && a.targetId === targetId)
    .sort((a, b) =>
      a.decidedAt === b.decidedAt ? a.id.localeCompare(b.id) : a.decidedAt.localeCompare(b.decidedAt),
    );
  return matches.length > 0 ? (matches[matches.length - 1] ?? null) : null;
}

export function isApprovedTarget(
  approvals: readonly ApprovalRecord[],
  targetType: ApprovalTargetType,
  targetId: string,
): boolean {
  return latestDecision(approvals, targetType, targetId)?.decision === 'approved';
}

export interface CreateApprovalRecordsInput {
  projectId: string;
  draft: RequirementDraft;
  /** Criteria in the draft that the person chooses to approve. */
  criterionIds: readonly string[];
  approver: { id: string; displayName: string };
  decidedAt: IsoTimestamp;
  decision: 'approved' | 'rejected';
  note?: string;
}

/**
 * Record a person's decision on a draft. This is the only way a draft gets
 * approval records. Extraction never calls this by itself.
 */
export function createApprovalRecords(input: CreateApprovalRecordsInput): ApprovalRecord[] {
  const known = new Set(input.draft.criteria.map((c) => c.id));
  for (const criterionId of input.criterionIds) {
    if (!known.has(criterionId)) {
      throw new Error(`Criterion ${criterionId} is not part of draft ${input.draft.requirement.id}.`);
    }
  }
  const records: ApprovalRecord[] = [];
  const base = {
    projectId: input.projectId,
    decision: input.decision,
    approver: input.approver,
    decidedAt: input.decidedAt,
    ...(input.note !== undefined ? { note: input.note } : {}),
  };
  records.push({
    ...base,
    id: `APR-REQ-${input.draft.requirement.id}`,
    targetType: 'requirement',
    targetId: input.draft.requirement.id,
  });
  for (const criterionId of input.criterionIds) {
    records.push({
      ...base,
      id: `APR-${criterionId}`,
      targetType: 'criterion',
      targetId: criterionId,
    });
  }
  return records;
}

/**
 * Keep only criteria whose latest human decision is "approved" (and whose
 * requirement is approved too). Everything else stays a draft.
 */
export function approvedCriteriaFromDrafts(
  drafts: readonly RequirementDraft[],
  approvals: readonly ApprovalRecord[],
): AcceptanceCriterion[] {
  const approved: AcceptanceCriterion[] = [];
  for (const draft of drafts) {
    if (!isApprovedTarget(approvals, 'requirement', draft.requirement.id)) continue;
    for (const criterion of draft.criteria) {
      if (isApprovedTarget(approvals, 'criterion', criterion.id)) {
        approved.push(criterion);
      }
    }
  }
  return approved;
}
