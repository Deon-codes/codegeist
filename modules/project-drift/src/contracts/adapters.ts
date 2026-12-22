import type { EvidenceItem } from './evidence';
import type { EvidenceSource, IsoTimestamp } from './source';

export interface EvidenceQuery {
  projectId: string;
  /** Inclusive lower bound on recordedAt. */
  since?: IsoTimestamp;
  /** Exclusive upper bound on recordedAt. */
  until?: IsoTimestamp;
}

/**
 * One port per evidence source: meeting (Loom), Jira, Confluence, Bitbucket
 * and tests. Each adapter brings items into the shared EvidenceItem shape
 * with a working source link.
 */
export interface EvidenceAdapter {
  readonly source: EvidenceSource;
  /** True when the adapter returns local mock data instead of live data. */
  readonly isMock: boolean;
  fetchEvidence(query: EvidenceQuery): Promise<EvidenceItem[]>;
}

/** The set of adapters the engine reads evidence from. */
export interface EvidenceAdapterRegistry {
  readonly adapters: readonly EvidenceAdapter[];
}
