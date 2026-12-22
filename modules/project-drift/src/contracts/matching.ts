import type { EvidenceItem } from './evidence';

/** How a matcher linked a criterion to evidence. */
export type MatchMethod = 'explicit-id' | 'semantic';

/** The criterion as a matcher sees it. Text comes from the baseline snapshot. */
export interface MatchQuery {
  criterionId: string;
  requirementId: string;
  text: string;
}

export interface MatchInput {
  queries: MatchQuery[];
  evidence: EvidenceItem[];
}

/**
 * One related criterion/evidence pair found by a matcher.
 *
 * score is a relatedness score only (0..1). It is not a verdict. A high score
 * must never become "Met" without the deterministic support rules.
 */
export interface MatchLink {
  criterionId: string;
  evidenceId: string;
  /** 0..1 relatedness score. */
  score: number;
  method: MatchMethod;
  /** Identifiers or terms that created the link, for audit. */
  signals: string[];
}

/**
 * Finds evidence related to a criterion.
 *
 * A matcher finds candidates only. It must not decide support, removal,
 * negation or any verdict.
 */
export interface EvidenceMatcher {
  readonly name: string;
  match(input: MatchInput): MatchLink[];
}
