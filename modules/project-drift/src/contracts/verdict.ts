/**
 * Verdicts assigned to a single acceptance criterion.
 *
 * Only the deterministic rule engine assigns a verdict. Matchers and LLMs
 * only find related evidence; they never mark a criterion Met.
 *
 * The exact rules for each verdict live in the rule engine and are documented
 * in the module README. Missing and Unverified are never the same thing:
 * Missing means the evidence shows the capability was removed or never
 * appears; Unverified means the evidence is related but too weak or unclear
 * to decide.
 */
export const VERDICTS = [
  'Met',
  'Partial',
  'Missing',
  'Approved change',
  'Drift',
  'Unverified',
] as const;

export type Verdict = (typeof VERDICTS)[number];

/** Short meaning of each verdict, shown in the dashboard. */
export const VERDICT_MEANING: Readonly<Record<Verdict, string>> = {
  Met: 'Evidence proves the criterion works.',
  Partial: 'Evidence proves only part of the criterion.',
  Missing: 'The criterion was not delivered and no removal was recorded.',
  'Approved change': 'The delivered behaviour differs from the baseline, and a person approved the change.',
  Drift: 'The delivered behaviour differs from the baseline without an approval.',
  Unverified: 'Related evidence exists, but it is too weak or unclear to decide.',
};
