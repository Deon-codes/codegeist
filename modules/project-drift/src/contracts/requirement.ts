import type { DocumentationRef, IsoTimestamp } from './source';

/**
 * A client commitment extracted from project documentation.
 *
 * A requirement is a heading only. Verdicts are never given to a requirement
 * directly. Verdicts are given to its atomic acceptance criteria.
 */
export interface Requirement {
  id: string;
  projectId: string;
  /** Short name, for example "Secure client sign-in". */
  title: string;
  /** The original commitment, close to the client's wording. */
  statement: string;
  /** Where the commitment was extracted from. */
  source: DocumentationRef;
  extraction: ExtractionInfo;
}

export interface ExtractionInfo {
  /** How the text was produced. "llm" is reserved and not used by the zero-cost default. */
  method: 'manual' | 'rule' | 'llm';
  extractedAt: IsoTimestamp;
  /** Person or component that produced the text. */
  extractor: string;
}

/**
 * One atomic, separately testable behaviour of a requirement.
 *
 * Example: "Secure client sign-in" splits into "Email login" and
 * "Google login". Each criterion is approved by a person and judged on its
 * own, so "Email login works" and "Google login is missing" can be reported
 * together.
 */
export interface AcceptanceCriterion {
  id: string;
  requirementId: string;
  /** Atomic behaviour, one testable claim. */
  text: string;
  kind: 'functional' | 'non_functional' | 'integration' | 'security' | 'other';
  /** Where this criterion was derived from (the requirement document or a person). */
  source: DocumentationRef;
  createdAt: IsoTimestamp;
}

/**
 * Draft produced by requirement extraction: one requirement plus its proposed
 * atomic criteria. A draft is a candidate only. It enters a baseline version
 * only after a person approves the criterion (see ApprovalRecord).
 */
export interface RequirementDraft {
  requirement: Requirement;
  criteria: AcceptanceCriterion[];
}
