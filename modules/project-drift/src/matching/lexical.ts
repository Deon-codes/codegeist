/**
 * Small, deterministic text helpers shared by the local matcher and the rule
 * engine. No external services, no LLM, no randomness.
 */

/** Words that do not help to link evidence to a criterion. */
export const STOP_WORDS: ReadonlySet<string> = new Set([
  'a', 'an', 'the', 'of', 'to', 'in', 'on', 'by', 'for', 'and', 'or', 'with',
  'from', 'after', 'before', 'every', 'each', 'show', 'send', 'record',
  'user', 'users', 'client', 'clients', 'admin', 'admins', 'portal',
  'allow', 'support', 'enable', 'provide', 'add', 'adds', 'can', 'also',
  'their', 'its', 'it', 'is', 'are', 'be', 'this', 'that', 'at', 'as',
  'into', 'up', 'down', 'when', 'then', 'new',
]);

/** Fixed synonym table for semantic overlap only (never for explicit links). */
export const SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  email: ['mail'],
  mail: ['email'],
  login: ['signin'],
  signin: ['login'],
  upload: ['uploading'],
  report: ['reporting'],
  weekly: ['week'],
  week: ['weekly'],
  csv: ['spreadsheet'],
};

/** Words that make a removal statement a proposal or a doubt, not a fact. */
export const UNCERTAIN_WORDS: readonly string[] = [
  'may', 'might', 'could', 'possibly', 'perhaps', 'consider', 'considers',
  'propose', 'proposes', 'proposed', 'asks', 'ask', 'asked', 'suggest',
  'suggests', 'suggested', 'discuss', 'discussed', 'plan', 'plans', 'planned',
];

export function normalizeToken(token: string): string {
  let t = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (
    t.length > 3 &&
    t.endsWith('s') &&
    !t.endsWith('ss') &&
    !t.endsWith('us') &&
    !t.endsWith('is')
  ) {
    t = t.slice(0, -1);
  }
  return t;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map(normalizeToken)
    .filter((t) => t.length > 0);
}

/** Content words of a criterion text. Order is kept, duplicates are removed. */
export function keyTerms(text: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const token of tokenize(text)) {
    if (token.length < 2 && !/[0-9]/.test(token)) continue;
    if (STOP_WORDS.has(token)) continue;
    if (!seen.has(token)) {
      seen.add(token);
      terms.push(token);
    }
  }
  return terms;
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function mentionsId(text: string, id: string): boolean {
  if (!id) return false;
  return new RegExp(`(?<![A-Za-z0-9-])${escapeRegExp(id)}(?![A-Za-z0-9-])`, 'i').test(text);
}

/** True when the sentence contains all key terms of the criterion text. */
export function containsAllKeyTerms(text: string, criterionText: string): boolean {
  const terms = keyTerms(criterionText);
  if (terms.length === 0) return false;
  const tokens = new Set(tokenize(text));
  return terms.every((term) => tokens.has(term));
}

/**
 * Sentence-level explicit link. Used for removal and restore statements,
 * because a negated sentence must name the criterion itself.
 */
export function sentenceLinksExplicitly(
  sentence: string,
  criterionId: string,
  criterionText: string,
): boolean {
  return mentionsId(sentence, criterionId) || containsAllKeyTerms(sentence, criterionText);
}

/**
 * Evidence-level explicit link: the criterion ID is named, or one sentence
 * (or the title) contains all key terms of the criterion.
 */
export function evidenceLinksExplicitly(
  evidence: { title: string; text: string },
  criterionId: string,
  criterionText: string,
): boolean {
  if (mentionsId(evidence.title, criterionId) || mentionsId(evidence.text, criterionId)) {
    return true;
  }
  if (containsAllKeyTerms(evidence.title, criterionText)) return true;
  return splitSentences(evidence.text).some((sentence) =>
    containsAllKeyTerms(sentence, criterionText),
  );
}

export interface SemanticOverlap {
  /** Share of criterion key terms found in the evidence (with synonyms), 0..1. */
  ratio: number;
  /** The criterion key terms that matched. */
  shared: string[];
}

export function semanticOverlap(
  evidence: { title: string; text: string },
  criterionText: string,
): SemanticOverlap {
  const terms = keyTerms(criterionText);
  if (terms.length === 0) return { ratio: 0, shared: [] };
  const tokens = new Set([...tokenize(evidence.title), ...tokenize(evidence.text)]);
  const shared = terms.filter((term) => {
    if (tokens.has(term)) return true;
    const synonyms = SYNONYMS[term] ?? [];
    return synonyms.some((synonym) => tokens.has(synonym));
  });
  return { ratio: shared.length / terms.length, shared };
}

/** Minimum share of criterion terms for a semantic (weak) link. */
export const SEMANTIC_LINK_THRESHOLD = 0.5;
