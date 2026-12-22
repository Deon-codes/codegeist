import { describe, expect, it } from 'vitest';
import { MOCK_DATASET, VERDICTS, VERDICT_MEANING } from '../src';
import type { ApprovalRecord } from '../src';

const isIsoTimestamp = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) && !Number.isNaN(Date.parse(value));

const isApproved = (approvals: ApprovalRecord[], id: string | null): boolean =>
  id !== null && approvals.some((a) => a.id === id && a.decision === 'approved');

describe('mock dataset: requirements and acceptance criteria', () => {
  const { requirements, criteria, documents } = MOCK_DATASET;

  it('has unique IDs', () => {
    const reqIds = requirements.map((r) => r.id);
    const critIds = criteria.map((c) => c.id);
    expect(new Set(reqIds).size).toBe(reqIds.length);
    expect(new Set(critIds).size).toBe(critIds.length);
  });

  it('links every criterion to an existing requirement', () => {
    const reqIds = new Set(requirements.map((r) => r.id));
    for (const criterion of criteria) {
      expect(reqIds.has(criterion.requirementId), criterion.id).toBe(true);
    }
  });

  it('splits a requirement into more than one atomic criterion', () => {
    const authCriteria = criteria.filter((c) => c.requirementId === 'REQ-AUTH');
    expect(authCriteria.map((c) => c.text)).toEqual(
      expect.arrayContaining(['Email and password login', 'Google login', 'Password reset by email']),
    );
  });

  it('gives every requirement and criterion a source document', () => {
    const knownDocs = new Set(documents.map((d) => `${d.source.kind}:${d.source.refId}`));
    for (const item of [...requirements, ...criteria]) {
      expect(item.source.title.length, item.id).toBeGreaterThan(0);
      expect(isIsoTimestamp(item.source.recordedAt), item.id).toBe(true);
      if (item.source.kind === 'manual') {
        expect(item.source.url, item.id).toBeNull();
      } else {
        expect(item.source.url ?? '', item.id).toMatch(/^https:\/\//);
        expect(knownDocs.has(`${item.source.kind}:${item.source.refId}`), item.id).toBe(true);
      }
    }
  });
});

describe('mock dataset: approvals and baseline versions', () => {
  const { approvals, criteria, requirements, baselines, changeRequests } = MOCK_DATASET;

  it('has unique IDs for approvals, change requests and evidence references', () => {
    expect(new Set(approvals.map((a) => a.id)).size).toBe(approvals.length);
    expect(new Set(changeRequests.map((c) => c.id)).size).toBe(changeRequests.length);
  });

  it('points every approval at an existing target', () => {
    const reqIds = new Set(requirements.map((r) => r.id));
    const critIds = new Set(criteria.map((c) => c.id));
    const chgIds = new Set(changeRequests.map((c) => c.id));
    for (const approval of approvals) {
      const targetId =
        approval.targetType === 'requirement'
          ? reqIds
          : approval.targetType === 'criterion'
            ? critIds
            : chgIds;
      expect(targetId.has(approval.targetId), approval.id).toBe(true);
      expect(approval.approver.displayName.length, approval.id).toBeGreaterThan(0);
      expect(isIsoTimestamp(approval.decidedAt), approval.id).toBe(true);
    }
  });

  it('contains only approved criteria in every baseline version', () => {
    const critById = new Map(criteria.map((c) => [c.id, c]));
    for (const baseline of baselines) {
      for (const entry of baseline.entries) {
        const criterion = critById.get(entry.criterionId);
        expect(criterion, entry.criterionId).toBeDefined();
        expect(criterion?.text, entry.criterionId).toBe(entry.text);
        const approval = approvals.find((a) => a.id === entry.approvalId);
        expect(approval?.decision, `${baseline.version}:${entry.criterionId}`).toBe('approved');
        expect(approval?.targetType, `${baseline.version}:${entry.criterionId}`).toBe('criterion');
        expect(approval?.targetId, `${baseline.version}:${entry.criterionId}`).toBe(entry.criterionId);
      }
    }
  });

  it('never baselines a rejected or unapproved criterion', () => {
    const v1 = baselines.find((b) => b.version === 1);
    expect(v1).toBeDefined();
    const ids = v1?.entries.map((e) => e.criterionId) ?? [];
    expect(ids).not.toContain('AC-AUTH-5'); // rejected by the client
    expect(ids).not.toContain('AC-SSO-1'); // never approved
  });

  it('builds version 1 as the initial baseline and version 2 from an approved change', () => {
    const v1 = baselines.find((b) => b.version === 1);
    const v2 = baselines.find((b) => b.version === 2);
    expect(v1?.previousVersion).toBeNull();
    expect(v1?.cause).toBe('initial');
    expect(v1?.changeRequestId).toBeNull();
    expect(v2?.previousVersion).toBe(1);
    expect(v2?.cause).toBe('approved_change');

    const change = changeRequests.find((c) => c.id === v2?.changeRequestId);
    expect(change, 'CHG-01').toBeDefined();
    expect(isApproved(approvals, change?.approvalId ?? null), 'CHG-01 approval').toBe(true);
    const v2Ids = v2?.entries.map((e) => e.criterionId) ?? [];
    expect(v2Ids).not.toContain(change?.criterionId);
    expect(v2?.entries.length).toBe((v1?.entries.length ?? 0) - 1);
  });

  it('keeps a change request without approval out of the baseline versions', () => {
    const pending = changeRequests.find((c) => c.id === 'CHG-02');
    expect(pending?.approvalId).toBeNull();
    expect(isApproved(approvals, pending?.approvalId ?? null)).toBe(false);
    for (const baseline of baselines) {
      expect(baseline.changeRequestId).not.toBe('CHG-02');
    }
  });
});

describe('mock dataset: evidence', () => {
  const { evidence, project } = MOCK_DATASET;

  it('has unique IDs', () => {
    expect(new Set(evidence.map((e) => e.id)).size).toBe(evidence.length);
  });

  it('covers all five evidence sources', () => {
    expect(new Set(evidence.map((e) => e.source))).toEqual(
      new Set(['meeting', 'jira', 'confluence', 'bitbucket', 'test']),
    );
  });

  it('gives every evidence item a source link, a timestamp and the project ID', () => {
    for (const item of evidence) {
      expect(item.projectId, item.id).toBe(project.id);
      expect(item.url, item.id).toMatch(/^https:\/\//);
      expect(item.title.length, item.id).toBeGreaterThan(0);
      expect(item.text.length, item.id).toBeGreaterThan(0);
      expect(isIsoTimestamp(item.recordedAt), item.id).toBe(true);
      expect(isIsoTimestamp(item.retrievedAt), item.id).toBe(true);
      expect(item.isMock, item.id).toBe(true);
    }
  });

  it('references only existing mock evidence from change requests', () => {
    const ids = new Set(evidence.map((e) => e.id));
    for (const change of MOCK_DATASET.changeRequests) {
      expect(ids.has(change.source.evidenceId), change.id).toBe(true);
    }
  });
});

describe('verdict contract', () => {
  it('lists the six verdicts and a meaning for each', () => {
    expect(VERDICTS).toEqual(['Met', 'Partial', 'Missing', 'Approved change', 'Drift', 'Unverified']);
    for (const verdict of VERDICTS) {
      expect(VERDICT_MEANING[verdict].length).toBeGreaterThan(0);
    }
  });
});
