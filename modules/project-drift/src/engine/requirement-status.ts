import type { BaselineVersion, ChangeRequest } from '../contracts/baseline';
import type { DriftFinding, DriftReport } from '../contracts/finding';
import type { Verdict } from '../contracts/verdict';

export type RequirementStatus = 'Met' | 'Partial' | 'Not met' | 'Approved change';

export interface RequirementCriterionLine {
  criterionId: string;
  criterionText: string;
  verdict: Verdict;
  findingId: string;
  changeRequestId: string | null;
}

export interface RequirementSummary {
  requirementId: string;
  status: RequirementStatus;
  /** Criteria that count toward the status. Approved remove/defer are left out. */
  activeCriteria: RequirementCriterionLine[];
  /** Approved remove/defer criteria, listed separately and not counted in the status. */
  removedByApprovedChange: RequirementCriterionLine[];
  counts: Record<Verdict, number>;
}

const emptyCounts = (): Record<Verdict, number> => ({
  Met: 0,
  Partial: 0,
  Missing: 0,
  'Approved change': 0,
  Drift: 0,
  Unverified: 0,
});

/**
 * Requirement-level status. Partial exists only here, never on a criterion.
 *
 * - Approved remove/defer criteria are left out of the status calculation and
 *   listed separately.
 * - If every criterion of the requirement is an approved remove/defer, the
 *   requirement status is "Approved change".
 * - Otherwise: all active criteria Met (or an approved modify) gives "Met";
 *   some Met and some not gives "Partial"; no Met gives "Not met".
 */
export function summarizeRequirements(input: {
  baseline: BaselineVersion;
  report: DriftReport;
  changeRequests: readonly ChangeRequest[];
}): RequirementSummary[] {
  const findingByCriterion = new Map<string, DriftFinding>(
    input.report.findings.map((f) => [f.criterionId, f]),
  );
  const changeById = new Map<string, ChangeRequest>(
    input.changeRequests.map((c) => [c.id, c]),
  );

  const byRequirement = new Map<string, RequirementSummary>();
  for (const entry of input.baseline.entries) {
    let summary = byRequirement.get(entry.requirementId);
    if (!summary) {
      summary = {
        requirementId: entry.requirementId,
        status: 'Not met',
        activeCriteria: [],
        removedByApprovedChange: [],
        counts: emptyCounts(),
      };
      byRequirement.set(entry.requirementId, summary);
    }
    const finding = findingByCriterion.get(entry.criterionId);
    if (!finding) continue;
    const line: RequirementCriterionLine = {
      criterionId: entry.criterionId,
      criterionText: entry.text,
      verdict: finding.verdict,
      findingId: finding.id,
      changeRequestId: finding.changeRequestId,
    };
    const change = finding.changeRequestId ? changeById.get(finding.changeRequestId) : undefined;
    const isApprovedRemoval =
      finding.verdict === 'Approved change' &&
      change !== undefined &&
      (change.kind === 'remove' || change.kind === 'defer');
    if (isApprovedRemoval) {
      summary.removedByApprovedChange.push(line);
    } else {
      summary.activeCriteria.push(line);
      summary.counts[finding.verdict] += 1;
    }
  }

  for (const summary of byRequirement.values()) {
    summary.activeCriteria.sort((a, b) => a.criterionId.localeCompare(b.criterionId));
    summary.removedByApprovedChange.sort((a, b) => a.criterionId.localeCompare(b.criterionId));
    const active = summary.activeCriteria;
    const satisfied = (line: RequirementCriterionLine): boolean =>
      line.verdict === 'Met' || line.verdict === 'Approved change';
    if (active.length === 0 && summary.removedByApprovedChange.length > 0) {
      summary.status = 'Approved change';
    } else if (active.every(satisfied)) {
      summary.status = 'Met';
    } else if (active.some(satisfied)) {
      summary.status = 'Partial';
    } else {
      summary.status = 'Not met';
    }
  }

  return [...byRequirement.values()].sort((a, b) =>
    a.requirementId.localeCompare(b.requirementId),
  );
}
