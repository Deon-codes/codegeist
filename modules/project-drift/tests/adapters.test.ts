import { describe, expect, it } from 'vitest';
import { MOCK_DATASET } from '../src';
import {
  createMockAdapterRegistry,
  createMockAdapters,
  fetchMockEvidence,
} from '../src/adapters/mock-adapters';

describe('mock evidence adapters', () => {
  it('gives one mock adapter for each of the five sources', () => {
    const adapters = createMockAdapters();
    expect(adapters.map((a) => a.source)).toEqual(['meeting', 'jira', 'confluence', 'bitbucket', 'test']);
    expect(adapters.every((a) => a.isMock)).toBe(true);
  });

  it('returns every mock evidence item from exactly one adapter', async () => {
    const registry = createMockAdapterRegistry();
    const all = await fetchMockEvidence({ projectId: MOCK_DATASET.project.id }, registry);
    expect(all.map((e) => e.id).sort()).toEqual(MOCK_DATASET.evidence.map((e) => e.id).sort());
    for (const item of all) {
      expect(item.isMock).toBe(true);
      expect(item.url).toMatch(/^https:\/\//);
    }
  });

  it('filters by project and by since/until bounds', async () => {
    const registry = createMockAdapterRegistry();
    const filtered = await fetchMockEvidence(
      {
        projectId: MOCK_DATASET.project.id,
        since: '2026-11-20T00:00:00.000Z',
        until: '2026-11-25T00:00:00.000Z',
      },
      registry,
    );
    expect(filtered.length).toBeGreaterThan(0);
    for (const item of filtered) {
      expect(item.recordedAt >= '2026-11-20T00:00:00.000Z').toBe(true);
      expect(item.recordedAt < '2026-11-25T00:00:00.000Z').toBe(true);
    }
    const other = await fetchMockEvidence({ projectId: 'other-project' }, registry);
    expect(other).toEqual([]);
  });

  it('does not invent evidence outside the source', async () => {
    const jira = createMockAdapters().find((a) => a.source === 'jira');
    expect(jira).toBeDefined();
    const items = await jira?.fetchEvidence({ projectId: MOCK_DATASET.project.id });
    expect(items?.every((e) => e.source === 'jira')).toBe(true);
  });
});
