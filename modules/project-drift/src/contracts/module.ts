import type { ApprovalRecord } from './approval';
import type { BaselineVersion, ChangeRequest } from './baseline';
import type { EvidenceItem } from './evidence';
import type { RequirementExtractionInput, RequirementExtractor } from './extraction';
import type { DriftReport } from './finding';
import type { AcceptanceCriterion, Requirement, RequirementDraft } from './requirement';
import type { IsoTimestamp } from './source';

/** State that the caller passes in to build the next baseline version. */
export interface CreateBaselineInput {
  projectId: string;
  createdBy: string;
  createdAt: IsoTimestamp;
  requirements: Requirement[];
  criteria: AcceptanceCriterion[];
  approvals: ApprovalRecord[];
  /** The last baseline version, or null for the first version. */
  previousBaseline: BaselineVersion | null;
  /**
   * Required when the new version follows an approved change request.
   * The engine checks that approvals contains an approving record for it.
   */
  changeRequest?: ChangeRequest;
}

/** Input for judging one baseline version against collected evidence. */
export interface EvaluateBaselineInput {
  baseline: BaselineVersion;
  /** Every evidence item to consider. Each item must have a source link. */
  evidence: EvidenceItem[];
  /** Change requests, so approved changes can be told apart from drift. */
  changeRequests: ChangeRequest[];
  /** Approval records, so the engine can verify change approvals. */
  approvals: ApprovalRecord[];
  evaluatedAt: IsoTimestamp;
}

/**
 * The Project Drift Detector module interface.
 *
 * Member 5 and the other members call the module through this interface.
 * The module never writes to Forge storage or to Atlassian products by
 * itself: callers pass data in and store the returned objects.
 */
export interface DriftDetector {
  readonly extractor: RequirementExtractor;

  /**
   * Propose requirements and atomic acceptance criteria from documents.
   * Returns candidates only. It never approves and never baselines.
   */
  extractRequirements(input: RequirementExtractionInput): Promise<RequirementDraft[]>;

  /**
   * Create the next baseline version from approved criteria only.
   * Throws if a criterion has no approving record, or if a version is skipped.
   */
  createBaselineVersion(input: CreateBaselineInput): Promise<BaselineVersion>;

  /**
   * Judge every criterion in the baseline snapshot.
   * Returns one finding per criterion, each with its sources, plus any
   * unrequested features found in the evidence.
   */
  evaluateBaseline(input: EvaluateBaselineInput): Promise<DriftReport>;
}
