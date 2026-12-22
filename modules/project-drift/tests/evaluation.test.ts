import { describe, expect, it } from 'vitest';
import { HELD_OUT_CASES, VERDICTS, formatEvalReport, runHeldOutEvaluation } from '../src';

describe('held-out evaluation set', () => {
  it('runs the frozen cases and reports precision and recall', async () => {
    const report = await runHeldOutEvaluation();
    // Printed so the real result is visible in test output. Cases are frozen:
    // the rules are not tuned against them.
    console.log(`\n${formatEvalReport(report)}\n`);

    expect(report.total).toBe(HELD_OUT_CASES.length);
    expect(report.passed + report.failed).toBe(report.total);
    expect(report.drift).toEqual(report.perVerdict.Drift);
    for (const verdict of VERDICTS) {
      const m = report.perVerdict[verdict];
      expect(m.precision).toBeGreaterThanOrEqual(0);
      expect(m.precision).toBeLessThanOrEqual(1);
      expect(m.recall).toBeGreaterThanOrEqual(0);
      expect(m.recall).toBeLessThanOrEqual(1);
      expect(m.predicted).toBe(m.truePositives + m.falsePositives);
      expect(m.expected).toBe(m.truePositives + m.falseNegatives);
    }
  });
});
