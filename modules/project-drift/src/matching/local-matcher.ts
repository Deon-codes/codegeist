import type { MatchInput, MatchLink, EvidenceMatcher, MatchQuery } from '../contracts/matching';
import type { EvidenceItem } from '../contracts/evidence';
import {
  evidenceLinksExplicitly,
  keyTerms,
  mentionsId,
  semanticOverlap,
  SEMANTIC_LINK_THRESHOLD,
  tokenize,
} from './lexical';

/**
 * Local deterministic matcher. Zero cost, no network, no LLM.
 *
 * It only finds related evidence. It never gives a verdict.
 * 1. Explicit link first: the criterion ID is named, or the evidence contains
 *    all key terms of the criterion. Score = 1.
 * 2. Semantic link second: at least half of the criterion key terms appear
 *    (synonyms allowed). Score = share of matched terms, below 1.
 */
export class LocalEvidenceMatcher implements EvidenceMatcher {
  readonly name = 'local-lexical-v1';

  match(input: MatchInput): MatchLink[] {
    const links: MatchLink[] = [];
    for (const query of input.queries) {
      for (const evidence of input.evidence) {
        const link = this.link(query, evidence);
        if (link) links.push(link);
      }
    }
    return links.sort((a, b) =>
      a.criterionId === b.criterionId
        ? a.evidenceId.localeCompare(b.evidenceId)
        : a.criterionId.localeCompare(b.criterionId),
    );
  }

  private link(query: MatchQuery, evidence: EvidenceItem): MatchLink | null {
    if (evidenceLinksExplicitly(evidence, query.criterionId, query.text)) {
      const tokens = new Set([...tokenize(evidence.title), ...tokenize(evidence.text)]);
      const signals =
        mentionsId(evidence.title, query.criterionId) || mentionsId(evidence.text, query.criterionId)
          ? [query.criterionId]
          : keyTerms(query.text).filter((term) => tokens.has(term));
      return {
        criterionId: query.criterionId,
        evidenceId: evidence.id,
        score: 1,
        method: 'explicit-id',
        signals: signals.length > 0 ? signals : [query.criterionId],
      };
    }
    const overlap = semanticOverlap(evidence, query.text);
    if (overlap.ratio >= SEMANTIC_LINK_THRESHOLD && overlap.shared.length >= 2) {
      return {
        criterionId: query.criterionId,
        evidenceId: evidence.id,
        score: Math.min(0.99, Number(overlap.ratio.toFixed(2))),
        method: 'semantic',
        signals: overlap.shared,
      };
    }
    return null;
  }
}

export const localMatcher = new LocalEvidenceMatcher();

export function createLocalMatcher(): EvidenceMatcher {
  return localMatcher;
}
