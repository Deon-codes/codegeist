/**
 * ChronoSync — Project Drift Detector (Member 4).
 *
 * Public entry point of the module. Member 5 and the other members import
 * the contracts, engine, evaluation runner and mock dataset from here.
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

// Extraction and human approval gate.
export { RuleRequirementExtractor, ruleExtractor } from './extraction/rule-extractor';
export {
  approvedCriteriaFromDrafts,
  createApprovalRecords,
  isApprovedTarget,
  latestDecision,
} from './extraction/approval-gate';

// Mock adapters (one per evidence source).
export {
  MockEvidenceAdapter,
  createMockAdapterRegistry,
  createMockAdapters,
  fetchMockEvidence,
} from './adapters/mock-adapters';

// Local deterministic matcher.
export { LocalEvidenceMatcher, createLocalMatcher, localMatcher } from './matching/local-matcher';
export {
  evidenceLinksExplicitly,
  keyTerms,
  semanticOverlap,
  sentenceLinksExplicitly,
  splitSentences,
  tokenize,
} from './matching/lexical';

// Deterministic rule engine.
export {
  changeRequestStatus,
  detectRemoval,
  evaluateBaselineReport,
  judgeCriterion,
} from './engine/verdict-engine';
export type { ChangeRequestStatus, EvaluateReportInput, JudgeContext } from './engine/verdict-engine';
export { DefaultDriftDetector, createDriftDetector, driftDetector } from './engine/detector';

// Requirement-level status (Partial exists only here).
export { summarizeRequirements } from './engine/requirement-status';
export type { RequirementCriterionLine, RequirementStatus, RequirementSummary } from './engine/requirement-status';

// Held-out evaluation (frozen cases; do not edit).
export { HELD_OUT_CASES, EVAL_EVALUATED_AT, EVAL_PROJECT_ID } from './eval/held-out-cases';
export type { EvalCase } from './eval/held-out-cases';
export { formatEvalReport, runHeldOutEvaluation } from './eval/run-eval';
export type { EvalCaseResult, EvalReport, VerdictMetrics } from './eval/run-eval';
