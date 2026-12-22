/**
 * ChronoSync — Project Drift Detector (Member 4).
 *
 * Public entry point of the module. Member 5 and the other members import
 * the contracts and the mock dataset from here.
 */

export type { DocumentationRef, EvidenceSource, IsoTimestamp, SourceRef } from './contracts/source';

export type {
  AcceptanceCriterion,
  ExtractionInfo,
  Requirement,
  RequirementDraft,
} from './contracts/requirement';

export type { ApprovalDecision, ApprovalRecord, ApprovalTargetType } from './contracts/approval';

export type {
  BaselineCause,
  BaselineEntry,
  BaselineVersion,
  ChangeRequest,
} from './contracts/baseline';

export type { EvidenceItem, EvidenceMetadata } from './contracts/evidence';

export { VERDICT_MEANING, VERDICTS } from './contracts/verdict';
export type { Verdict } from './contracts/verdict';

export type { DriftFinding, DriftOrigin, DriftReport, UnrequestedFeature } from './contracts/finding';

export type { EvidenceMatcher, MatchInput, MatchLink, MatchMethod, MatchQuery } from './contracts/matching';

export type { LlmMatcher, LlmRelatednessRequest, LlmRelatednessResult } from './contracts/llm';

export type { EvidenceAdapter, EvidenceAdapterRegistry, EvidenceQuery } from './contracts/adapters';

export type {
  RequirementDocument,
  RequirementExtractionInput,
  RequirementExtractor,
} from './contracts/extraction';

export type { CreateBaselineInput, DriftDetector, EvaluateBaselineInput } from './contracts/module';

export { MOCK_DATASET, MOCK_PROJECT, MOCK_RETRIEVED_AT } from './mocks';
export type { DriftMockDataset } from './mocks';
