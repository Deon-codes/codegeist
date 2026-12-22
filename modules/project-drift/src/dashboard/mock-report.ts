import {
  MOCK_DATASET,
  MOCK_RETRIEVED_AT,
  driftDetector,
  summarizeRequirements,
} from '../index';
import type { ApprovalRecord, BaselineVersion, ChangeRequest, DriftReport, EvidenceItem, Requirement, RequirementSummary } from '../index';

export interface BaselineDashboardData {
  version: number;
  createdAt: string;
  createdBy: string;
  cause: 'initial' | 'approved_change';
  changeRequestId: string | null;
  report: DriftReport;
  summaries: RequirementSummary[];
  requirementTitles: Record<string, string>;
}

export interface DashboardDataset {
  requirements: Requirement[];
  baselines: BaselineVersion[];
  evidence: EvidenceItem[];
  changeRequests: ChangeRequest[];
  approvals: ApprovalRecord[];
}

/** Run the real engine over the mock Northwind project. */
export const buildMockDashboardData = (): Promise<BaselineDashboardData[]> =>
  buildDashboardData(MOCK_DATASET, MOCK_RETRIEVED_AT);

/**
 * Run the real engine over a project for every baseline version, newest first.
 * The dashboard shows drift findings only.
 */
export async function buildDashboardData(dataset: DashboardDataset, evaluatedAt: string): Promise<BaselineDashboardData[]> {
  const requirementTitles = Object.fromEntries(
    dataset.requirements.map((r) => [r.id, r.title]),
  );
  const results: BaselineDashboardData[] = [];
  for (const baseline of dataset.baselines) {
    const report = await driftDetector.evaluateBaseline({
      baseline,
      evidence: dataset.evidence,
      changeRequests: dataset.changeRequests,
      approvals: dataset.approvals,
      evaluatedAt,
    });
    const summaries = summarizeRequirements({
      baseline,
      report,
      changeRequests: dataset.changeRequests,
    });
    results.push({
      version: baseline.version,
      createdAt: baseline.createdAt,
      createdBy: baseline.createdBy,
      cause: baseline.cause,
      changeRequestId: baseline.changeRequestId,
      report,
      summaries,
      requirementTitles,
    });
  }
  return results.sort((a, b) => b.version - a.version);
}

export const dashboardProject = MOCK_DATASET.project;
export const dashboardRetrievedAt = MOCK_RETRIEVED_AT;
export const dashboardEvidence = MOCK_DATASET.evidence;
