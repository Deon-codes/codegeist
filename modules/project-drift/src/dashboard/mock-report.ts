import {
  MOCK_DATASET,
  MOCK_RETRIEVED_AT,
  driftDetector,
  summarizeRequirements,
} from '../index';
import type { DriftReport, RequirementSummary } from '../index';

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

/**
 * Run the real engine over the mock Northwind project for every baseline
 * version. The dashboard shows drift findings only.
 */
export async function buildMockDashboardData(): Promise<BaselineDashboardData[]> {
  const requirementTitles = Object.fromEntries(
    MOCK_DATASET.requirements.map((r) => [r.id, r.title]),
  );
  const results: BaselineDashboardData[] = [];
  for (const baseline of MOCK_DATASET.baselines) {
    const report = await driftDetector.evaluateBaseline({
      baseline,
      evidence: MOCK_DATASET.evidence,
      changeRequests: MOCK_DATASET.changeRequests,
      approvals: MOCK_DATASET.approvals,
      evaluatedAt: MOCK_RETRIEVED_AT,
    });
    const summaries = summarizeRequirements({
      baseline,
      report,
      changeRequests: MOCK_DATASET.changeRequests,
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
