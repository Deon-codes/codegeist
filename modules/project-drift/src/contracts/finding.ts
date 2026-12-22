import type { Verdict } from './verdict';
import type { EvidenceSource, IsoTimestamp, SourceRef } from './source';

/** The earliest recorded evidence item that shows a deviation or an approved change. */
export interface DriftOrigin {
  evidenceId: string;
  source: EvidenceSource;
  sourceId: string;
  url: string;
  recordedAt: IsoTimestamp;
  /** Short quote from the evidence text. */
  excerpt: string;
  /** One-line description of what this evidence shows. */
  summary: string;
}

/** Verdict and evidence trail for one baselined acceptance criterion. */
export interface DriftFinding {
  id: string;
  projectId: string;
  /** Baseline version that the criterion was judged against. */
  baselineVersion: number;
  criterionId: string;
  requirementId: string;
  /** Criterion text from the baseline snapshot. */
  criterionText: string;
  verdict: Verdict;
  /** ID of the rule that produced the verdict, for audit. */
  ruleId: string;
  /** Plain-language explanation of the verdict. */
  rationale: string;
  /** Every evidence item used for this verdict. Empty only for Missing and Unverified. */
  evidenceIds: string[];
  /** Source links for every evidence item used. Shown in the dashboard. */
  sources: SourceRef[];
  /** Earliest recorded origin of the deviation or change. Null when not applicable. */
  origin: DriftOrigin | null;
  /** Change request that justifies an "Approved change" verdict. Otherwise null. */
  changeRequestId: string | null;
}

/**
 * A delivered feature that no baseline criterion asks for.
 *
 * Flagged in a separate list, not as a failure. Every entry points to evidence.
 */
export interface UnrequestedFeature {
  id: string;
  projectId: string;
  title: string;
  summary: string;
  evidenceIds: string[];
  sources: SourceRef[];
  /** Earliest recorded evidence timestamp for this feature. */
  firstSeenAt: IsoTimestamp;
}

/** Full result of evaluating one baseline version. */
export interface DriftReport {
  projectId: string;
  baselineVersion: number;
  generatedAt: IsoTimestamp;
  /** Exactly one finding per criterion in the baseline snapshot. */
  findings: DriftFinding[];
  unrequestedFeatures: UnrequestedFeature[];
}
