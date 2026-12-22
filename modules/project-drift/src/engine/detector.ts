import type { ApprovalRecord } from '../contracts/approval';
import type { BaselineEntry, BaselineVersion, ChangeRequest } from '../contracts/baseline';
import type { DriftDetector, CreateBaselineInput, EvaluateBaselineInput } from '../contracts/module';
import type { DriftReport } from '../contracts/finding';
import type { RequirementExtractionInput } from '../contracts/extraction';
import type { EvidenceMatcher } from '../contracts/matching';
import type { RequirementDraft } from '../contracts/requirement';
import { isApprovedTarget, latestDecision } from '../extraction/approval-gate';
import { ruleExtractor } from '../extraction/rule-extractor';
import { localMatcher } from '../matching/local-matcher';
import { evaluateBaselineReport } from './verdict-engine';

function assertApproved(approvals: readonly ApprovalRecord[], targetType: 'criterion' | 'change', id: string): void {
  if (!isApprovedTarget(approvals, targetType, id)) {
    throw new Error(
      targetType === 'criterion'
        ? `Criterion ${id} has no approving ApprovalRecord and cannot enter a baseline.`
        : `Change request ${id} has no approving ApprovalRecord and cannot create a baseline version.`,
    );
  }
}

function toEntry(
  criterion: { id: string; requirementId: string; text: string; source: BaselineEntry['source'] },
  approvals: readonly ApprovalRecord[],
): BaselineEntry {
  const decision = latestDecision(approvals, 'criterion', criterion.id);
  if (!decision || decision.decision !== 'approved') {
    throw new Error(`Criterion ${criterion.id} has no approving ApprovalRecord and cannot enter a baseline.`);
  }
  return {
    criterionId: criterion.id,
    requirementId: criterion.requirementId,
    text: criterion.text,
    approvalId: decision.id,
    source: criterion.source,
  };
}

function applyChange(
  entries: readonly BaselineEntry[],
  change: ChangeRequest,
): BaselineEntry[] {
  const exists = entries.some((e) => e.criterionId === change.criterionId);
  if (!exists) {
    throw new Error(`Change request ${change.id} points at ${change.criterionId}, which is not in the previous baseline.`);
  }
  if (change.kind === 'remove' || change.kind === 'defer') {
    return entries.filter((e) => e.criterionId !== change.criterionId);
  }
  if (change.proposedText === null || change.proposedText.trim().length === 0) {
    throw new Error(`Change request ${change.id} is a modify change, so proposedText is required.`);
  }
  return entries.map((e) =>
    e.criterionId === change.criterionId ? { ...e, text: change.proposedText ?? e.text } : e,
  );
}

/**
 * Default DriftDetector implementation. Pure functions over the input data:
 * it never writes to Forge storage or to Atlassian products.
 */
export class DefaultDriftDetector implements DriftDetector {
  readonly extractor;
  private readonly matcher: EvidenceMatcher;

  constructor(extractor = ruleExtractor, matcher: EvidenceMatcher = localMatcher) {
    this.extractor = extractor;
    this.matcher = matcher;
  }

  async extractRequirements(input: RequirementExtractionInput): Promise<RequirementDraft[]> {
    return this.extractor.extract(input);
  }

  async createBaselineVersion(input: CreateBaselineInput): Promise<BaselineVersion> {
    const previous = input.previousBaseline;

    if (previous && previous.projectId !== input.projectId) {
      throw new Error('Previous baseline belongs to another project.');
    }
    if (input.changeRequest && input.changeRequest.projectId !== input.projectId) {
      throw new Error('Change request belongs to another project.');
    }

    if (previous) {
      if (!input.changeRequest) {
        throw new Error('A new baseline version after the first needs an approved change request.');
      }
      assertApproved(input.approvals, 'change', input.changeRequest.id);
      const entries = applyChange(previous.entries, input.changeRequest);
      return {
        projectId: input.projectId,
        version: previous.version + 1,
        previousVersion: previous.version,
        createdAt: input.createdAt,
        createdBy: input.createdBy,
        cause: 'approved_change',
        changeRequestId: input.changeRequest.id,
        entries,
      };
    }

    if (input.changeRequest) {
      throw new Error('The first baseline version cannot come from a change request.');
    }

    const requirementIds = new Set(input.requirements.map((r) => r.id));
    const entries: BaselineEntry[] = [];
    const seen = new Set<string>();
    for (const criterion of input.criteria) {
      if (!requirementIds.has(criterion.requirementId)) {
        throw new Error(`Criterion ${criterion.id} points at unknown requirement ${criterion.requirementId}.`);
      }
      if (seen.has(criterion.id)) {
        throw new Error(`Criterion ${criterion.id} appears twice.`);
      }
      seen.add(criterion.id);
      assertApproved(input.approvals, 'criterion', criterion.id);
      entries.push(toEntry(criterion, input.approvals));
    }
    if (entries.length === 0) {
      throw new Error('A baseline version needs at least one approved criterion.');
    }

    return {
      projectId: input.projectId,
      version: 1,
      previousVersion: null,
      createdAt: input.createdAt,
      createdBy: input.createdBy,
      cause: 'initial',
      changeRequestId: null,
      entries,
    };
  }

  async evaluateBaseline(input: EvaluateBaselineInput): Promise<DriftReport> {
    return evaluateBaselineReport(
      {
        projectId: input.baseline.projectId,
        baselineVersion: input.baseline.version,
        entries: input.baseline.entries,
        evidence: input.evidence,
        changeRequests: input.changeRequests,
        approvals: input.approvals,
        evaluatedAt: input.evaluatedAt,
      },
      this.matcher,
    );
  }
}

export function createDriftDetector(
  extractor = ruleExtractor,
  matcher: EvidenceMatcher = localMatcher,
): DriftDetector {
  return new DefaultDriftDetector(extractor, matcher);
}

export const driftDetector = createDriftDetector();
