import { VERDICTS } from '../contracts/verdict';
import type { Verdict } from '../contracts/verdict';
import type { BaselineEntry } from '../contracts/baseline';
import { evaluateBaselineReport } from '../engine/verdict-engine';
import { EVAL_EVALUATED_AT, EVAL_PROJECT_ID, HELD_OUT_CASES } from './held-out-cases';
import type { EvalCase } from './held-out-cases';

export interface EvalCaseResult {
  id: string;
  title: string;
  expectedVerdict: Verdict;
  actualVerdict: Verdict;
  expectedOrigin: string | null;
  actualOrigin: string | null;
  rationale: string;
  passed: boolean;
  failures: string[];
}

export interface VerdictMetrics {
  expected: number;
  predicted: number;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
}

export interface EvalReport {
  total: number;
  passed: number;
  failed: number;
  accuracy: number;
  /** Precision and recall of the Drift verdict (the main drift detector alert). */
  drift: VerdictMetrics;
  perVerdict: Record<Verdict, VerdictMetrics>;
  results: EvalCaseResult[];
}

function ratio(numerator: number, denominator: number): number {
  if (denominator === 0) return 1;
  return Number((numerator / denominator).toFixed(3));
}

function emptyMetrics(): VerdictMetrics {
  return {
    expected: 0,
    predicted: 0,
    truePositives: 0,
    falsePositives: 0,
    falseNegatives: 0,
    precision: 1,
    recall: 1,
  };
}

export async function runHeldOutEvaluation(
  cases: readonly EvalCase[] = HELD_OUT_CASES,
): Promise<EvalReport> {
  const results: EvalCaseResult[] = [];
  const perVerdict = Object.fromEntries(VERDICTS.map((v) => [v, emptyMetrics()])) as Record<
    Verdict,
    VerdictMetrics
  >;

  for (const evalCase of cases) {
    const entry: BaselineEntry = {
      criterionId: evalCase.criterionId,
      requirementId: `REQ-${evalCase.id}`,
      text: evalCase.criterionText,
      approvalId: 'APR-EVAL-CRITERION',
      source: {
        kind: 'manual',
        refId: `eval-${evalCase.id}`,
        title: `Held-out eval case ${evalCase.id}`,
        url: null,
        recordedAt: EVAL_EVALUATED_AT,
      },
    };
    const report = evaluateBaselineReport({
      projectId: EVAL_PROJECT_ID,
      baselineVersion: 1,
      entries: [entry],
      evidence: evalCase.evidence,
      changeRequests: evalCase.changeRequests ?? [],
      approvals: evalCase.approvals ?? [],
      evaluatedAt: EVAL_EVALUATED_AT,
    });
    const finding = report.findings[0];
    const actualVerdict: Verdict = finding?.verdict ?? 'Unverified';
    const actualOrigin = finding?.origin?.evidenceId ?? null;
    const rationale = finding?.rationale ?? '';
    const failures: string[] = [];
    if (actualVerdict !== evalCase.expected.verdict) {
      failures.push(`verdict: expected ${evalCase.expected.verdict}, got ${actualVerdict}`);
    }
    if (actualOrigin !== evalCase.expected.originEvidenceId) {
      failures.push(`origin: expected ${String(evalCase.expected.originEvidenceId)}, got ${String(actualOrigin)}`);
    }
    for (const phrase of evalCase.expected.rationaleIncludes ?? []) {
      if (!rationale.toLowerCase().includes(phrase.toLowerCase())) {
        failures.push(`rationale is missing "${phrase}"`);
      }
    }
    results.push({
      id: evalCase.id,
      title: evalCase.title,
      expectedVerdict: evalCase.expected.verdict,
      actualVerdict,
      expectedOrigin: evalCase.expected.originEvidenceId,
      actualOrigin,
      rationale,
      passed: failures.length === 0,
      failures,
    });

    const expectedMetrics = perVerdict[evalCase.expected.verdict];
    expectedMetrics.expected += 1;
    const predictedMetrics = perVerdict[actualVerdict];
    predictedMetrics.predicted += 1;
    if (evalCase.expected.verdict === actualVerdict) {
      expectedMetrics.truePositives += 1;
    } else {
      expectedMetrics.falseNegatives += 1;
      predictedMetrics.falsePositives += 1;
    }
  }

  for (const verdict of VERDICTS) {
    const m = perVerdict[verdict];
    m.precision = ratio(m.truePositives, m.truePositives + m.falsePositives);
    m.recall = ratio(m.truePositives, m.truePositives + m.falseNegatives);
  }

  const passed = results.filter((r) => r.passed).length;
  return {
    total: results.length,
    passed,
    failed: results.length - passed,
    accuracy: ratio(passed, results.length),
    drift: perVerdict.Drift,
    perVerdict,
    results,
  };
}

/** Plain-text report for the terminal. */
export function formatEvalReport(report: EvalReport): string {
  const lines: string[] = [];
  lines.push('Held-out evaluation (frozen; never tuned)');
  lines.push(`Cases: ${report.total}  Passed: ${report.passed}  Failed: ${report.failed}  Accuracy: ${report.accuracy}`);
  lines.push('');
  lines.push('Per-case result:');
  for (const r of report.results) {
    const mark = r.passed ? 'PASS' : 'FAIL';
    lines.push(
      `  [${mark}] ${r.id} expected=${r.expectedVerdict} actual=${r.actualVerdict}` +
        (r.passed ? '' : `  -- ${r.failures.join('; ')}`),
    );
  }
  lines.push('');
  lines.push('Per-verdict precision / recall:');
  for (const verdict of VERDICTS) {
    const m = report.perVerdict[verdict];
    lines.push(
      `  ${verdict.padEnd(16)} expected=${m.expected} predicted=${m.predicted} precision=${m.precision} recall=${m.recall}`,
    );
  }
  lines.push('');
  lines.push(
    `Drift detection: precision=${report.drift.precision} recall=${report.drift.recall}`,
  );
  return lines.join('\n');
}
