import { describe, expect, it } from 'vitest';
import { MOCK_DATASET } from '../src';
import type { EvidenceItem, MatchQuery } from '../src';
import { localMatcher } from '../src/matching/local-matcher';
import { keyTerms, semanticOverlap } from '../src/matching/lexical';

const evidence = (id: string, text: string, title = ''): EvidenceItem => ({
  id,
  projectId: 'p',
  source: 'meeting',
  sourceId: id,
  title,
  text,
  url: `https://example.test/${id}`,
  recordedAt: '2026-11-01T00:00:00.000Z',
  retrievedAt: '2026-11-02T00:00:00.000Z',
  isMock: true,
});

describe('local lexical matcher', () => {
  it('links by explicit criterion ID first', () => {
    const links = localMatcher.match({
      queries: [{ criterionId: 'AC-1', requirementId: 'REQ-1', text: 'Google login' }],
      evidence: [evidence('E1', 'Covers AC-1. Google login was dropped.')],
    });
    expect(links).toHaveLength(1);
    expect(links[0]?.method).toBe('explicit-id');
    expect(links[0]?.score).toBe(1);
    expect(links[0]?.signals).toContain('AC-1');
  });

  it('links by all key terms without an ID (explicit)', () => {
    const links = localMatcher.match({
      queries: [{ criterionId: 'AC-1', requirementId: 'REQ-1', text: 'Google login' }],
      evidence: [evidence('E1', 'Decision: Google login removed from scope.')],
    });
    expect(links).toHaveLength(1);
    expect(links[0]?.method).toBe('explicit-id');
  });

  it('never gives a link a score above 1 and never makes a verdict', () => {
    const queries: MatchQuery[] = MOCK_DATASET.baselines[1]?.entries.map((e) => ({
      criterionId: e.criterionId,
      requirementId: e.requirementId,
      text: e.text,
    })) ?? [];
    const links = localMatcher.match({ queries, evidence: MOCK_DATASET.evidence });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.score).toBeGreaterThanOrEqual(0);
      expect(link.score).toBeLessThanOrEqual(1);
      expect(['explicit-id', 'semantic']).toContain(link.method);
      expect(link).not.toHaveProperty('verdict');
    }
  });

  it('does not link unrelated evidence', () => {
    const links = localMatcher.match({
      queries: [{ criterionId: 'AC-1', requirementId: 'REQ-1', text: 'Google login' }],
      evidence: [evidence('E1', 'The office kitchen closes at five.')],
    });
    expect(links).toEqual([]);
  });

  it('marks semantic-only links below 1', () => {
    const text = 'Export weekly CSV report';
    const ev = evidence('E1', 'CSV export is postponed to phase 2.');
    const overlap = semanticOverlap(ev, text);
    expect(overlap.ratio).toBeGreaterThanOrEqual(0.5);
    expect(overlap.ratio).toBeLessThan(1);
    const links = localMatcher.match({
      queries: [{ criterionId: 'AC-1', requirementId: 'REQ-1', text }],
      evidence: [ev],
    });
    expect(links[0]?.method).toBe('semantic');
    expect(links[0]?.score).toBeLessThan(1);
  });

  it('drops filler words from key terms', () => {
    expect(keyTerms('Show upload progress to the user')).toEqual(['upload', 'progress']);
    expect(keyTerms('Email and password login')).toEqual(['email', 'password', 'login']);
  });
});
