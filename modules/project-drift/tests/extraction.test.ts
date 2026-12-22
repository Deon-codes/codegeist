import { describe, expect, it } from 'vitest';
import { MOCK_DATASET } from '../src';
import {
  approvedCriteriaFromDrafts,
  createApprovalRecords,
  isApprovedTarget,
  latestDecision,
} from '../src/extraction/approval-gate';
import { RuleRequirementExtractor, ruleExtractor } from '../src/extraction/rule-extractor';

const input = {
  projectId: MOCK_DATASET.project.id,
  documents: MOCK_DATASET.documents,
  extractedAt: '2026-11-06T09:00:00.000Z',
  extractor: 'rule-test',
};

describe('requirement extraction', () => {
  it('proposes requirements and atomic criteria from the SOW and kickoff transcript', async () => {
    const drafts = await ruleExtractor.extract(input);
    expect(drafts.length).toBeGreaterThanOrEqual(6);

    const sow = drafts.filter((d) => d.requirement.source.refId === 'conf-8801');
    expect(sow.map((d) => d.requirement.title)).toEqual(
      expect.arrayContaining([
        'Secure client sign-in',
        'Client document upload',
        'Automated welcome email',
        'Admin reporting dashboard',
        'Audit trail',
      ]),
    );

    const signIn = sow.find((d) => d.requirement.id === 'REQ-2-1');
    expect(signIn?.criteria.map((c) => c.text)).toEqual([
      'Sign in with email and password',
      'Sign in with Google',
      'Reset their password by email',
    ]);

    const kickoff = drafts.filter((d) => d.requirement.source.refId === 'loom-4471');
    expect(kickoff.length).toBe(1);
    expect(kickoff[0]?.requirement.statement.toLowerCase()).toContain('single sign-on');
  });

  it('gives every draft stable IDs, a source, a timestamp and the rule method', async () => {
    const drafts = await ruleExtractor.extract(input);
    const ids = drafts.flatMap((d) => [d.requirement.id, ...d.criteria.map((c) => c.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const draft of drafts) {
      expect(draft.requirement.extraction).toEqual({
        method: 'rule',
        extractedAt: input.extractedAt,
        extractor: 'rule-test',
      });
      expect(draft.requirement.statement.length).toBeGreaterThan(0);
      for (const criterion of draft.criteria) {
        expect(criterion.requirementId).toBe(draft.requirement.id);
        expect(criterion.text.length).toBeGreaterThan(0);
        expect(criterion.source).toBe(draft.requirement.source);
      }
    }
  });

  it('never creates approval records by itself', async () => {
    const drafts = await new RuleRequirementExtractor().extract(input);
    expect(drafts.every((d) => !('approvalId' in d.requirement))).toBe(true);
    expect(drafts.flatMap((d) => d.criteria).every((c) => !('approvalId' in c))).toBe(true);
  });

  it('returns drafts only, so nothing enters a baseline before a person approves', async () => {
    const drafts = await ruleExtractor.extract(input);
    expect(approvedCriteriaFromDrafts(drafts, [])).toEqual([]);
  });
});

describe('human approval gate', () => {
  it('records approvals for the requirement and only the chosen criteria', async () => {
    const drafts = await ruleExtractor.extract(input);
    const draft = drafts.find((d) => d.requirement.id === 'REQ-2-1');
    expect(draft).toBeDefined();
    if (!draft) return;

    const approvals = createApprovalRecords({
      projectId: input.projectId,
      draft,
      criterionIds: ['AC-2-1-1', 'AC-2-1-2'],
      approver: { id: 'acc-priya', displayName: 'Priya Sharma (Client Product Owner)' },
      decidedAt: '2026-11-06T10:00:00.000Z',
      decision: 'approved',
    });

    expect(approvals.map((a) => a.targetId)).toEqual(['REQ-2-1', 'AC-2-1-1', 'AC-2-1-2']);
    const approved = approvedCriteriaFromDrafts(drafts, approvals);
    expect(approved.map((c) => c.id)).toEqual(['AC-2-1-1', 'AC-2-1-2']);
    expect(isApprovedTarget(approvals, 'criterion', 'AC-2-1-3')).toBe(false);
  });

  it('uses the latest decision when a person changes their mind', () => {
    const first = createApprovalRecords({
      projectId: 'p',
      draft: {
        requirement: {
          id: 'REQ-1',
          projectId: 'p',
          title: 'T',
          statement: 'S',
          source: { kind: 'manual', refId: 'm', title: 'Manual', url: null, recordedAt: '2026-01-01T00:00:00.000Z' },
          extraction: { method: 'manual', extractedAt: '2026-01-01T00:00:00.000Z', extractor: 'test' },
        },
        criteria: [
          {
            id: 'AC-1',
            requirementId: 'REQ-1',
            text: 'Thing',
            kind: 'functional',
            source: { kind: 'manual', refId: 'm', title: 'Manual', url: null, recordedAt: '2026-01-01T00:00:00.000Z' },
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      criterionIds: ['AC-1'],
      approver: { id: 'a', displayName: 'A' },
      decidedAt: '2026-01-02T00:00:00.000Z',
      decision: 'rejected',
    });
    expect(isApprovedTarget(first, 'criterion', 'AC-1')).toBe(false);
    const second = createApprovalRecords({
      projectId: 'p',
      draft: {
        requirement: {
          id: 'REQ-1',
          projectId: 'p',
          title: 'T',
          statement: 'S',
          source: { kind: 'manual', refId: 'm', title: 'Manual', url: null, recordedAt: '2026-01-01T00:00:00.000Z' },
          extraction: { method: 'manual', extractedAt: '2026-01-01T00:00:00.000Z', extractor: 'test' },
        },
        criteria: [
          {
            id: 'AC-1',
            requirementId: 'REQ-1',
            text: 'Thing',
            kind: 'functional',
            source: { kind: 'manual', refId: 'm', title: 'Manual', url: null, recordedAt: '2026-01-01T00:00:00.000Z' },
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      },
      criterionIds: ['AC-1'],
      approver: { id: 'a', displayName: 'A' },
      decidedAt: '2026-01-03T00:00:00.000Z',
      decision: 'approved',
    });
    const all = [...first, ...second];
    expect(latestDecision(all, 'criterion', 'AC-1')?.decision).toBe('approved');
    expect(isApprovedTarget(all, 'criterion', 'AC-1')).toBe(true);
  });
});
