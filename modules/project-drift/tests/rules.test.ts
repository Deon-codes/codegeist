import { describe, expect, it } from 'vitest';
import { MOCK_DATASET, driftDetector } from '../src';
import type {
  ApprovalRecord,
  BaselineEntry,
  ChangeRequest,
  DriftFinding,
  EvidenceItem,
  EvidenceMetadata,
  EvidenceSource,
  Verdict,
} from '../src';
import { evaluateBaselineReport } from '../src/engine/verdict-engine';

const PROJECT = 'proj-test';

const T = (day: number, hour = 9, minute = 0): string =>
  `2026-11-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

function ev(
  id: string,
  source: EvidenceSource,
  sourceId: string,
  text: string,
  recordedAt: string,
  metadata?: EvidenceMetadata,
  title = '',
): EvidenceItem {
  return {
    id,
    projectId: PROJECT,
    source,
    sourceId,
    title: title || id,
    text,
    url: `https://test.example/${source}/${sourceId}/${id}`,
    recordedAt,
    retrievedAt: '2026-12-01T00:00:00.000Z',
    isMock: true,
    metadata,
  };
}

function judge(
  criterionId: string,
  text: string,
  evidence: EvidenceItem[],
  changeRequests: ChangeRequest[] = [],
  approvals: ApprovalRecord[] = [],
  evidenceProjectId = PROJECT,
): DriftFinding {
  const entry: BaselineEntry = {
    criterionId,
    requirementId: 'REQ-1',
    text,
    approvalId: 'APR-C',
    source: { kind: 'manual', refId: 'doc', title: 'Doc', url: null, recordedAt: T(1) },
  };
  const report = evaluateBaselineReport({
    projectId: PROJECT,
    baselineVersion: 1,
    entries: [entry],
    evidence: evidence.map((e) => ({ ...e, projectId: e.projectId === PROJECT ? evidenceProjectId : e.projectId })),
    changeRequests,
    approvals,
    evaluatedAt: '2026-12-31T00:00:00.000Z',
  });
  const finding = report.findings[0];
  if (!finding) throw new Error('missing finding');
  return finding;
}

const deferChange = (
  id: string,
  criterionId: string,
  approvalId: string | null,
  sourceItem: EvidenceItem,
  requestedAt: string,
): ChangeRequest => ({
  id,
  projectId: PROJECT,
  criterionId,
  kind: 'defer',
  description: 'Defer to phase 2.',
  proposedText: null,
  source: {
    evidenceId: sourceItem.id,
    source: sourceItem.source,
    sourceId: sourceItem.sourceId,
    title: sourceItem.title,
    url: sourceItem.url,
    recordedAt: sourceItem.recordedAt,
  },
  requestedBy: 'Engineering',
  requestedAt,
  approvalId,
});

const approval = (
  id: string,
  targetType: 'change' | 'criterion',
  targetId: string,
  decision: 'approved' | 'rejected',
  decidedAt: string,
): ApprovalRecord => ({
  id,
  projectId: PROJECT,
  targetType,
  targetId,
  decision,
  approver: { id: 'a', displayName: 'Client Approver' },
  decidedAt,
});

describe('rule R4: Met needs a passing test or merged code', () => {
  it('gives Met for a passing test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('T1', 'test', 'e2e-google', 'Google login — passed.', T(2), { testOutcome: 'passed' }),
    ]);
    expect(f.verdict).toBe('Met');
    expect(f.origin).toBeNull();
  });

  it('gives Met for merged code (bitbucket status Merged)', () => {
    const f = judge('AC-1', 'Google login', [
      ev('B1', 'bitbucket', 'pr-1', 'Google login provider.', T(2), { status: 'Merged' }),
    ]);
    expect(f.verdict).toBe('Met');
  });

  it('gives Unverified for a Done status alone', () => {
    const f = judge('AC-1', 'Google login', [
      ev('J1', 'jira', 'ONB-1', 'Google login implemented. Covers AC-1.', T(2), { status: 'Done' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.rationale.toLowerCase()).toContain('done');
  });

  it('gives Met for a Done ticket plus a passing test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('J1', 'jira', 'ONB-1', 'Google login implemented. Covers AC-1.', T(2), { status: 'Done' }),
      ev('T1', 'test', 'e2e-google', 'Google login — passed.', T(3), { testOutcome: 'passed' }),
    ]);
    expect(f.verdict).toBe('Met');
  });
});

describe('rule R3/R5: a Done ticket with a failing test and test ordering', () => {
  it('gives Unverified, not Met, for a Done ticket with a failing test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('J1', 'jira', 'ONB-1', 'Google login implemented. Covers AC-1.', T(2), { status: 'Done' }),
      ev('T1', 'test', 'e2e-google', 'Google login — failed.', T(3), { testOutcome: 'failed' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.rationale).toContain('test failing');
    expect(f.sources.map((s) => s.evidenceId).sort()).toEqual(['J1', 'T1']);
  });

  it('replaces an older failing result with a newer passing result for the same test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('T1', 'test', 'e2e-google', 'Google login — failed.', T(2), { testOutcome: 'failed' }),
      ev('T2', 'test', 'e2e-google', 'Google login — passed.', T(4), { testOutcome: 'passed' }),
    ]);
    expect(f.verdict).toBe('Met');
    expect(f.evidenceIds).not.toContain('T1');
  });

  it('replaces an older passing result with a newer failing result for the same test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('T1', 'test', 'e2e-google', 'Google login — passed.', T(2), { testOutcome: 'passed' }),
      ev('T2', 'test', 'e2e-google', 'Google login — failed.', T(4), { testOutcome: 'failed' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.rationale).toContain('test failing');
    expect(f.origin).toBeNull();
  });

  it('gives Unverified when two results for the same test have the same time and differ', () => {
    const f = judge('AC-1', 'Google login', [
      ev('T1', 'test', 'e2e-google', 'Google login — passed.', T(2), { testOutcome: 'passed' }),
      ev('T2', 'test', 'e2e-google', 'Google login — failed.', T(2), { testOutcome: 'failed' }),
    ]);
    expect(f.verdict).toBe('Unverified');
  });

  it('gives Unverified with "test failing" when only the latest test failed', () => {
    const f = judge('AC-1', 'Google login', [
      ev('T1', 'test', 'e2e-google', 'Google login — failed.', T(2), { testOutcome: 'failed' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.rationale).toContain('test failing');
  });
});

describe('rule R2: Drift and removal origin', () => {
  it('reports Drift with the earliest removal as origin', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is dropped from scope.', T(3)),
      ev('C1', 'confluence', 'c1', 'Google login removed from the MVP scope.', T(4)),
    ]);
    expect(f.verdict).toBe('Drift');
    expect(f.origin?.evidenceId).toBe('M1');
    expect(f.sources.map((s) => s.evidenceId)).toEqual(expect.arrayContaining(['M1', 'C1']));
  });

  it('keeps the origin as the first removal since the last restore', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is postponed to phase 2.', T(3)),
      ev('M2', 'meeting', 'm2', 'Google login is restored to scope.', T(5)),
      ev('M3', 'meeting', 'm3', 'Google login is dropped again.', T(8)),
    ]);
    expect(f.verdict).toBe('Drift');
    expect(f.origin?.evidenceId).toBe('M3');
  });
});

describe('rule R2: removal and restore rules', () => {
  it('gives Met when a removal is followed by a passing test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is dropped from scope.', T(3)),
      ev('T1', 'test', 'e2e-google', 'Google login — passed.', T(6), { testOutcome: 'passed' }),
    ]);
    expect(f.verdict).toBe('Met');
    expect(f.origin).toBeNull();
  });

  it('gives Met when a removal is followed by an explicit restore and merged code', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is dropped from scope.', T(3)),
      ev('M2', 'meeting', 'm2', 'Google login is restored to scope.', T(5)),
      ev('B1', 'bitbucket', 'pr-1', 'Google login provider.', T(6), { status: 'Merged' }),
    ]);
    expect(f.verdict).toBe('Met');
    expect(f.origin).toBeNull();
  });

  it('gives Unverified when there is only an explicit restore', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is dropped from scope.', T(3)),
      ev('M2', 'meeting', 'm2', 'Google login is restored to scope.', T(5)),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.origin).toBeNull();
  });

  it('treats "no longer postponed" as a restore', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is postponed to phase 2.', T(3)),
      ev('M2', 'meeting', 'm2', 'Google login is no longer postponed.', T(5)),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.origin).toBeNull();
  });

  it('treats "no longer fails" as positive, not as a removal', () => {
    const f = judge('AC-1', 'Password reset by email', [
      ev('B1', 'bitbucket', 'pr-1', 'Password reset by email no longer fails.', T(3), { status: 'Merged' }),
    ]);
    expect(f.verdict).toBe('Met');
  });

  it('treats "not removed" as no removal', () => {
    const f = judge('AC-1', 'Weekly CSV export', [
      ev('J1', 'jira', 'ONB-1', 'Weekly CSV export is not removed from scope. Covers AC-1.', T(3), { status: 'Done' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.verdict).not.toBe('Drift');
  });

  it('does not treat a semantic-only removal as Drift (returns Unverified)', () => {
    const f = judge('AC-1', 'Export weekly CSV report', [
      ev('M1', 'meeting', 'm1', 'CSV export is postponed to phase 2.', T(3)),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.origin).toBeNull();
  });

  it('treats unclear or possible removal wording as Unverified', () => {
    const f = judge('AC-1', 'Provide offline mode', [
      ev('M1', 'meeting', 'm1', 'Offline mode may be removed later.', T(3)),
    ]);
    expect(f.verdict).toBe('Unverified');
  });

  it('treats a request to postpone as a proposal, not a removal', () => {
    const f = judge('AC-1', 'Welcome email', [
      ev('J1', 'jira', 'ONB-1', 'Welcome email not started. Engineering asks to postpone to phase 2. Covers AC-1.', T(3), { status: 'To Do' }),
    ]);
    expect(f.verdict).toBe('Missing');
  });

  it('treats "only" that excludes a required part as a removal', () => {
    const f = judge('AC-1', 'Upload PDF and DOCX files', [
      ev('M1', 'meeting', 'm1', 'PDF file uploads only are supported, as noted for AC-1.', T(3)),
    ]);
    expect(f.verdict).toBe('Drift');
    expect(f.origin?.evidenceId).toBe('M1');
  });

  it('returns Unverified when merged code follows a removal without a restore or passing test', () => {
    const f = judge('AC-1', 'Google login', [
      ev('M1', 'meeting', 'm1', 'Google login is dropped from scope.', T(3)),
      ev('B1', 'bitbucket', 'pr-1', 'Google login provider.', T(6), { status: 'Merged' }),
    ]);
    expect(f.verdict).toBe('Unverified');
  });
});

describe('rule R1: approved changes and pending changes', () => {
  it('gives Approved change for an approved defer with no other evidence', () => {
    const request = ev('REQ-1', 'meeting', 'req-1', 'Client agreed to defer.', T(4));
    const f = judge(
      'AC-1',
      'Filter clients by onboarding stage',
      [],
      [deferChange('CHG-1', 'AC-1', 'APR-1', request, T(4, 10))],
      [approval('APR-1', 'change', 'CHG-1', 'approved', T(5))],
    );
    expect(f.verdict).toBe('Approved change');
    expect(f.changeRequestId).toBe('CHG-1');
    expect(f.origin?.evidenceId).toBe('REQ-1');
    expect(f.evidenceIds).toEqual(['REQ-1']);
    expect(f.sources[0]?.url).toBe(request.url);
  });

  it('uses the first removal since the last restore as origin for an approved defer', () => {
    const first = ev('M1', 'meeting', 'm1', 'Filter clients by onboarding stage is postponed.', T(4));
    const second = ev('M2', 'meeting', 'm2', 'Filter clients by onboarding stage is confirmed postponed.', T(6));
    const f = judge(
      'AC-1',
      'Filter clients by onboarding stage',
      [first, second],
      [deferChange('CHG-1', 'AC-1', 'APR-1', first, T(4, 10))],
      [approval('APR-1', 'change', 'CHG-1', 'approved', T(5))],
    );
    expect(f.verdict).toBe('Approved change');
    expect(f.origin?.evidenceId).toBe('M1');
  });

  it('never treats a pending change as approval: removal evidence gives Drift and names the pending change', () => {
    const removal = ev('M1', 'meeting', 'm1', 'Welcome email is dropped from scope.', T(4));
    const request = ev('REQ-1', 'meeting', 'req-1', 'Engineering asks to postpone the welcome email.', T(4, 10));
    const f = judge(
      'AC-1',
      'Welcome email',
      [removal, ev('W1', 'meeting', 'w1', 'Welcome email is dropped from scope.', T(4))],
      [deferChange('CHG-2', 'AC-1', null, request, T(4, 10))],
    );
    expect(f.verdict).toBe('Drift');
    expect(f.rationale).toContain('CHG-2');
    expect(f.rationale.toLowerCase()).toContain('pending');
  });

  it('gives Missing for a pending change with only To Do evidence, and names the pending change', () => {
    const request = ev('REQ-1', 'jira', 'req-1', 'Engineering asks to postpone.', T(4));
    const f = judge(
      'AC-1',
      'Welcome email',
      [ev('J1', 'jira', 'ONB-1', 'Welcome email not started. Covers AC-1.', T(4), { status: 'To Do' })],
      [deferChange('CHG-2', 'AC-1', null, request, T(4, 10))],
    );
    expect(f.verdict).toBe('Missing');
    expect(f.rationale).toContain('CHG-2');
    expect(f.rationale.toLowerCase()).toContain('pending');
  });

  it('gives Drift when a change request was rejected', () => {
    const removal = ev('M1', 'meeting', 'm1', 'Welcome email is cancelled for the MVP.', T(4));
    const request = ev('REQ-1', 'meeting', 'req-1', 'Engineering asks to postpone.', T(4, 10));
    const f = judge(
      'AC-1',
      'Welcome email',
      [removal],
      [deferChange('CHG-3', 'AC-1', 'APR-3', request, T(4, 10))],
      [approval('APR-3', 'change', 'CHG-3', 'rejected', T(5))],
    );
    expect(f.verdict).toBe('Drift');
    expect(f.rationale).toContain('CHG-3');
  });
});

describe('rule R6: Missing and atomic criteria', () => {
  it('gives Missing with no evidence and no origin', () => {
    const f = judge('AC-1', 'Audit log', []);
    expect(f.verdict).toBe('Missing');
    expect(f.evidenceIds).toEqual([]);
    expect(f.sources).toEqual([]);
    expect(f.origin).toBeNull();
  });

  it('gives Missing for In Progress evidence only', () => {
    const f = judge('AC-1', 'Audit log', [
      ev('J1', 'jira', 'ONB-1', 'Audit log started. No implementation merged yet. Covers AC-1.', T(4), { status: 'In Progress' }),
    ]);
    expect(f.verdict).toBe('Missing');
    expect(f.evidenceIds).toEqual(['J1']);
  });

  it('gives one verdict for a criterion with "and", never Partial', () => {
    const f = judge('AC-1', 'Email and password login', [
      ev('J1', 'jira', 'ONB-1', 'Email and password login implemented. Covers AC-1.', T(4), { status: 'Done' }),
    ]);
    expect(f.verdict).toBe('Unverified');
    expect(f.verdict).not.toBe('Partial');
  });

  it('ignores evidence that belongs to another project', () => {
    const f = judge(
      'AC-1',
      'Audit log',
      [ev('J1', 'jira', 'ONB-1', 'Audit log implemented. Covers AC-1.', T(4), { status: 'Done' })],
      [],
      [],
      'other-project',
    );
    expect(f.verdict).toBe('Missing');
  });
});

describe('mock dataset evaluation', () => {
  const v1 = MOCK_DATASET.baselines.find((b) => b.version === 1);
  const v2 = MOCK_DATASET.baselines.find((b) => b.version === 2);
  if (!v1 || !v2) throw new Error('mock baselines missing');

  it('gives the expected verdicts for baseline v2', async () => {
    const report = await driftDetector.evaluateBaseline({
      baseline: v2,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    expect(report.findings).toHaveLength(v2.entries.length);
    const byId = new Map(report.findings.map((f) => [f.criterionId, f]));
    const verdicts: Record<string, Verdict> = {
      'AC-AUTH-1': 'Met',
      'AC-AUTH-2': 'Drift',
      'AC-AUTH-3': 'Unverified',
      'AC-UPLOAD-1': 'Met',
      'AC-UPLOAD-2': 'Missing',
      'AC-WELCOME-1': 'Missing',
      'AC-REPORT-1': 'Unverified',
      'AC-AUDIT-1': 'Missing',
    };
    for (const [criterionId, verdict] of Object.entries(verdicts)) {
      expect(byId.get(criterionId)?.verdict, criterionId).toBe(verdict);
    }
    expect(byId.get('AC-AUTH-2')?.origin?.evidenceId).toBe('EV-MTG-01');
    expect(byId.get('AC-AUTH-2')?.origin?.url).toMatch(/^https:\/\//);
    expect(byId.get('AC-WELCOME-1')?.rationale).toContain('CHG-02');
    expect(byId.get('AC-REPORT-1')?.verdict).toBe('Unverified');
    expect(byId.get('AC-AUTH-3')?.verdict).toBe('Unverified');
    expect(report.findings.every((f) => f.sources.every((s) => s.url.startsWith('https://')))).toBe(true);
  });

  it('lists ONB-110 Slack notification as the only unrequested feature', async () => {
    const report = await driftDetector.evaluateBaseline({
      baseline: v2,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    expect(report.unrequestedFeatures.map((u) => u.evidenceIds[0])).toEqual(['EV-JIRA-110']);
    expect(report.unrequestedFeatures[0]?.title).toContain('Slack');
  });

  it('gives Approved change for AC-REPORT-2 in baseline v1 with origin EV-MTG-02', async () => {
    const report = await driftDetector.evaluateBaseline({
      baseline: v1,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    const finding = report.findings.find((f) => f.criterionId === 'AC-REPORT-2');
    expect(finding?.verdict).toBe('Approved change');
    expect(finding?.changeRequestId).toBe('CHG-01');
    expect(finding?.origin?.evidenceId).toBe('EV-MTG-02');
  });

  it('returns exactly one finding per baseline criterion', async () => {
    const report = await driftDetector.evaluateBaseline({
      baseline: v1,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    expect(report.findings.map((f) => f.criterionId).sort()).toEqual(
      v1.entries.map((e) => e.criterionId).sort(),
    );
  });
});
