import type { EvidenceAdapter, EvidenceAdapterRegistry, EvidenceQuery } from '../contracts/adapters';
import type { EvidenceItem } from '../contracts/evidence';
import type { EvidenceSource } from '../contracts/source';
import { MOCK_EVIDENCE } from '../mocks/evidence';

const SOURCES: readonly EvidenceSource[] = ['meeting', 'jira', 'confluence', 'bitbucket', 'test'];

/**
 * In-memory mock adapter. It reads a fixed list of evidence items, so the
 * engine and dashboard run without Jira, Confluence, Bitbucket, Loom or a
 * Forge app.
 */
export class MockEvidenceAdapter implements EvidenceAdapter {
  readonly source: EvidenceSource;
  readonly isMock = true;
  private readonly items: readonly EvidenceItem[];

  constructor(source: EvidenceSource, items: readonly EvidenceItem[]) {
    this.source = source;
    this.items = items;
  }

  async fetchEvidence(query: EvidenceQuery): Promise<EvidenceItem[]> {
    return this.items
      .filter((item) => {
        if (item.source !== this.source) return false;
        if (item.projectId !== query.projectId) return false;
        if (query.since !== undefined && item.recordedAt < query.since) return false;
        if (query.until !== undefined && item.recordedAt >= query.until) return false;
        return true;
      })
      .sort((a, b) =>
        a.recordedAt === b.recordedAt ? a.id.localeCompare(b.id) : a.recordedAt.localeCompare(b.recordedAt),
      );
  }
}

export function createMockAdapters(items: readonly EvidenceItem[] = MOCK_EVIDENCE): EvidenceAdapter[] {
  return SOURCES.map((source) => new MockEvidenceAdapter(source, items));
}

export function createMockAdapterRegistry(
  items: readonly EvidenceItem[] = MOCK_EVIDENCE,
): EvidenceAdapterRegistry {
  return { adapters: createMockAdapters(items) };
}

/** Fetch evidence from every mock adapter and merge the results. */
export async function fetchMockEvidence(
  query: EvidenceQuery,
  registry: EvidenceAdapterRegistry = createMockAdapterRegistry(),
): Promise<EvidenceItem[]> {
  const batches = await Promise.all(registry.adapters.map((adapter) => adapter.fetchEvidence(query)));
  return batches.flat().sort((a, b) =>
    a.recordedAt === b.recordedAt ? a.id.localeCompare(b.id) : a.recordedAt.localeCompare(b.recordedAt),
  );
}
