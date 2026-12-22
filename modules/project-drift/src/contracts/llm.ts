import type { EvidenceItem } from './evidence';
import type { MatchQuery } from './matching';

export interface LlmRelatednessRequest {
  query: MatchQuery;
  evidence: EvidenceItem;
}

export interface LlmRelatednessResult {
  related: boolean;
  /** 0..1 relatedness score. */
  score: number;
  /** One-line reason from the model, kept for audit. */
  rationale: string;
}

/**
 * Port for LLM-based relatedness scoring.
 *
 * The team zero-cost policy forbids paid AI APIs and Forge LLMs (billed from
 * the first token). No provider is wired. The default matcher is local and
 * deterministic. This port exists so an approved zero-cost model can be added
 * later without changing callers.
 */
export interface LlmMatcher {
  readonly name: string;
  scoreRelatedness(request: LlmRelatednessRequest): Promise<LlmRelatednessResult>;
}
