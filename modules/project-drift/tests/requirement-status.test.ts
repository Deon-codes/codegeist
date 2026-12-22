import { describe, expect, it } from 'vitest';
import {
  MOCK_DATASET,
  createApprovalRecords,
  driftDetector,
  ruleExtractor,
  summarizeRequirements,
} from '../src';
import type { BaselineVersion, ChangeRequest, DriftFinding, DriftReport, Verdict } from '../src';

const baseline = (entries: Array<[string, string]>): BaselineVersion => ({
  projectId: 'p',
  version: 1,
  previousVersion: null,
  createdAt: '2026-11-01T00:00:00.000Z',
  createdBy: 'Test',
  cause: 'initial',
  changeRequestId: null,
  entries: entries.map(([criterionId, requirementId]) => ({
    criterionId,
    requirementId,
    text: criterionId,
    approvalId: 'APR',
    source: { kind: 'manual', refId: 'doc', title: 'Doc', url: null, recordedAt: '2026-11-01T00:00:00.000Z' },
  })),
});

const finding = (
  criterionId: string,
  requirementId: string,
  verdict: Verdict,
  changeRequestId: string | null = null,
): DriftFinding => ({
  id: `FND-${criterionId}`,
  projectId: 'p',
  baselineVersion: 1,
  criterionId,
  requirementId,
  criterionText: criterionId,
  verdict,
  ruleId: 'test',
  rationale: 'test',
  evidenceIds: [],
  sources: [],
  origin: null,
  changeRequestId,
});

const defer = (id: string, criterionId: string): ChangeRequest => ({
  id,
  projectId: 'p',
  criterionId,
  kind: 'defer',
  description: 'Deferred.',
  proposedText: null,
  source: {
    evidenceId: 'EV',
    source: 'meeting',
    sourceId: 'm',
    title: 'Meeting',
    url: 'https://example.test/m',
    recordedAt: '2026-11-01T00:00:00.000Z',
  },
  requestedBy: 'Client',
  requestedAt: '2026-11-01T00:00:00.000Z',
  approvalId: 'APR',
});

const report = (findings: DriftFinding[]): DriftReport => ({
  projectId: 'p',
  baselineVersion: 1,
  generatedAt: '2026-12-01T00:00:00.000Z',
  findings,
  unrequestedFeatures: [],
});

describe('requirement-level status', () => {
  it('is Partial when some criteria are Met and some are not, and never Partial on a criterion', () => {
    const summaries = summarizeRequirements({
      baseline: baseline([['AC-1', 'REQ-1'], ['AC-2', 'REQ-1']]),
      report: report([finding('AC-1', 'REQ-1', 'Met'), finding('AC-2', 'REQ-1', 'Unverified')]),
      changeRequests: [],
    });
    expect(summaries).toHaveLength(1);
    expect(summaries[0]?.status).toBe('Partial');
    expect(summaries[0]?.counts.Met).toBe(1);
    expect(summaries[0]?.counts.Unverified).toBe(1);
  });

  it('is Met when all active criteria are Met', () => {
    const summaries = summarizeRequirements({
      baseline: baseline([['AC-1', 'REQ-1'], ['AC-2', 'REQ-1']]),
      report: report([finding('AC-1', 'REQ-1', 'Met'), finding('AC-2', 'REQ-1', 'Met')]),
      changeRequests: [],
    });
    expect(summaries[0]?.status).toBe('Met');
  });

  it('is Not met when no criterion is Met', () => {
    const summaries = summarizeRequirements({
      baseline: baseline([['AC-1', 'REQ-1'], ['AC-2', 'REQ-1']]),
      report: report([finding('AC-1', 'REQ-1', 'Missing'), finding('AC-2', 'REQ-1', 'Drift')]),
      changeRequests: [],
    });
    expect(summaries[0]?.status).toBe('Not met');
    expect(summaries[0]?.counts.Missing).toBe(1);
    expect(summaries[0]?.counts.Drift).toBe(1);
  });

  it('leaves approved remove/defer criteria out of the status and lists them separately', () => {
    const summaries = summarizeRequirements({
      baseline: baseline([['AC-1', 'REQ-1'], ['AC-2', 'REQ-1']]),
      report: report([
        finding('AC-1', 'REQ-1', 'Met'),
        finding('AC-2', 'REQ-1', 'Approved change', 'CHG-1'),
      ]),
      changeRequests: [defer('CHG-1', 'AC-2')],
    });
    expect(summaries[0]?.status).toBe('Met');
    expect(summaries[0]?.activeCriteria.map((c) => c.criterionId)).toEqual(['AC-1']);
    expect(summaries[0]?.removedByApprovedChange.map((c) => c.criterionId)).toEqual(['AC-2']);
    expect(summaries[0]?.counts['Approved change']).toBe(0);
  });

  it('shows Approved change when all criteria are approved removals', () => {
    const summaries = summarizeRequirements({
      baseline: baseline([['AC-1', 'REQ-1'], ['AC-2', 'REQ-1']]),
      report: report([
        finding('AC-1', 'REQ-1', 'Approved change', 'CHG-1'),
        finding('AC-2', 'REQ-1', 'Approved change', 'CHG-2'),
      ]),
      changeRequests: [defer('CHG-1', 'AC-1'), defer('CHG-2', 'AC-2')],
    });
    expect(summaries[0]?.status).toBe('Approved change');
    expect(summaries[0]?.activeCriteria).toEqual([]);
    expect(summaries[0]?.removedByApprovedChange).toHaveLength(2);
  });

  it('on the mock data: REQ-AUTH is Partial in v2 and REQ-REPORT lists AC-REPORT-2 separately in v1', async () => {
    const v1 = MOCK_DATASET.baselines.find((b) => b.version === 1);
    const v2 = MOCK_DATASET.baselines.find((b) => b.version === 2);
    if (!v1 || !v2) throw new Error('mock baselines missing');
    const reportV1 = await driftDetector.evaluateBaseline({
      baseline: v1,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    const reportV2 = await driftDetector.evaluateBaseline({
      baseline: v2,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: '2026-12-02T08:00:00.000Z',
    });
    const v1Req = summarizeRequirements({ baseline: v1, report: reportV1, changeRequests: MOCK_DATASET.changeRequests });
    const v2Req = summarizeRequirements({ baseline: v2, report: reportV2, changeRequests: MOCK_DATASET.changeRequests });

    expect(v2Req.find((r) => r.requirementId === 'REQ-AUTH')?.status).toBe('Partial');

    const reportReqV1 = v1Req.find((r) => r.requirementId === 'REQ-REPORT');
    expect(reportReqV1?.removedByApprovedChange.map((c) => c.criterionId)).toEqual(['AC-REPORT-2']);
    expect(reportReqV1?.activeCriteria.map((c) => c.criterionId)).toEqual(['AC-REPORT-1']);
    expect(reportReqV1?.status).toBe('Not met');

    const reportReqV2 = v2Req.find((r) => r.requirementId === 'REQ-REPORT');
    expect(reportReqV2?.removedByApprovedChange).toEqual([]);
  });
});

describe('baseline versioning with human approval', () => {
  it('creates version 1 from approved criteria only and rejects an unapproved criterion', async () => {
    const drafts = await ruleExtractor.extract({
      projectId: MOCK_DATASET.project.id,
      documents: MOCK_DATASET.documents,
      extractedAt: '2026-11-06T09:00:00.000Z',
      extractor: 'extractor',
    });
    const draft = drafts.find((d) => d.requirement.id === 'REQ-2-1');
    if (!draft) throw new Error('draft missing');
    const approvals = createApprovalRecords({
      projectId: MOCK_DATASET.project.id,
      draft,
      criterionIds: ['AC-2-1-1', 'AC-2-1-2'],
      approver: { id: 'acc-priya', displayName: 'Priya Sharma' },
      decidedAt: '2026-11-06T10:00:00.000Z',
      decision: 'approved',
    });

    const version = await driftDetector.createBaselineVersion({
      projectId: MOCK_DATASET.project.id,
      createdBy: 'Maya Chen',
      createdAt: '2026-11-06T12:00:00.000Z',
      requirements: [draft.requirement],
      criteria: draft.criteria.filter((c) => c.id !== 'AC-2-1-3'),
      approvals,
      previousBaseline: null,
    });
    expect(version.version).toBe(1);
    expect(version.cause).toBe('initial');
    expect(version.entries.map((e) => e.criterionId)).toEqual(['AC-2-1-1', 'AC-2-1-2']);
    expect(version.entries.every((e) => e.approvalId.length > 0)).toBe(true);

    await expect(
      driftDetector.createBaselineVersion({
        projectId: MOCK_DATASET.project.id,
        createdBy: 'Maya Chen',
        createdAt: '2026-11-06T12:00:00.000Z',
        requirements: [draft.requirement],
        criteria: [draft.criteria[2]!],
        approvals,
        previousBaseline: null,
      }),
    ).rejects.toThrow(/no approving ApprovalRecord/);
  });

  it('creates version 2 only from an approved change request', async () => {
    const v1 = MOCK_DATASET.baselines.find((b) => b.version === 1);
    const chg01 = MOCK_DATASET.changeRequests.find((c) => c.id === 'CHG-01');
    const chg02 = MOCK_DATASET.changeRequests.find((c) => c.id === 'CHG-02');
    if (!v1 || !chg01 || !chg02) throw new Error('mock data missing');

    const v2 = await driftDetector.createBaselineVersion({
      projectId: MOCK_DATASET.project.id,
      createdBy: 'Maya Chen',
      createdAt: '2026-11-26T10:00:00.000Z',
      requirements: MOCK_DATASET.requirements,
      criteria: MOCK_DATASET.criteria,
      approvals: MOCK_DATASET.approvals,
      previousBaseline: v1,
      changeRequest: chg01,
    });
    expect(v2.version).toBe(2);
    expect(v2.previousVersion).toBe(1);
    expect(v2.cause).toBe('approved_change');
    expect(v2.changeRequestId).toBe('CHG-01');
    expect(v2.entries.map((e) => e.criterionId)).not.toContain('AC-REPORT-2');
    expect(v1.entries.map((e) => e.criterionId)).toContain('AC-REPORT-2');

    await expect(
      driftDetector.createBaselineVersion({
        projectId: MOCK_DATASET.project.id,
        createdBy: 'Maya Chen',
        createdAt: '2026-11-26T10:00:00.000Z',
        requirements: MOCK_DATASET.requirements,
        criteria: MOCK_DATASET.criteria,
        approvals: MOCK_DATASET.approvals,
        previousBaseline: v1,
        changeRequest: chg02,
      }),
    ).rejects.toThrow(/no approving ApprovalRecord/);

    await expect(
      driftDetector.createBaselineVersion({
        projectId: MOCK_DATASET.project.id,
        createdBy: 'Maya Chen',
        createdAt: '2026-11-26T10:00:00.000Z',
        requirements: MOCK_DATASET.requirements,
        criteria: MOCK_DATASET.criteria,
        approvals: MOCK_DATASET.approvals,
        previousBaseline: v1,
      }),
    ).rejects.toThrow(/change request/);
  });
});
