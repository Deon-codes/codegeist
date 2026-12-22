import { describe, expect, it, test } from 'vitest';
import { buildAlerts } from '../src/engine/alerts';
import { forecastProject } from '../src/engine/forecast';
import { buildRecoveryPlan, recommend } from '../src/engine/recommendations';
import { emptyScenario, simulate } from '../src/engine/simulator';
import { createDemoSource, DEMO_PROJECTS } from '../src/fixtures/demo';
import { createDeadlineImpactModule } from '../src/services/deliveryForecast';
import type { ProjectSnapshot } from '../src/types/project';
import { dep, snapshot, task } from './helpers';

const [northwind, harbor, atlas, meridian] = DEMO_PROJECTS as [ProjectSnapshot, ProjectSnapshot, ProjectSnapshot, ProjectSnapshot];

describe('simulator', () => {
  const project = snapshot({ tasks: [task('A', 6), task('B', 6), task('C', 2)], dependencies: [dep('A', 'B', 'soft'), dep('A', 'C')] });
  it('overlaps a preferred order but never a hard dependency', () => {
    expect(simulate(project, { ...emptyScenario(), overlapDependencyIds: ['A->B'] })).toMatchObject({ recoveredDays: 4, rejected: [] });
    const hard = simulate(project, { ...emptyScenario(), overlapDependencyIds: ['A->C'] });
    expect(hard.recoveredDays).toBe(0);
    expect(hard.rejected[0]).toContain('cannot overlap');
  });
  it('reports a change that makes things worse', () => {
    expect(simulate(project, { ...emptyScenario(), remainingHours: { A: 64 } }).recoveredDays).toBe(-2);
  });
  it('rejects invalid input', () => {
    expect(simulate(project, { ...emptyScenario(), remainingHours: { A: -1 }, reassignTo: { B: 'nobody' }, resolvedBlockerIds: ['?'] }).rejected).toHaveLength(3);
  });
  it('does not treat a busy helper as free', () => {
    const p = snapshot({ tasks: [task('A', 4, { assigneeIds: ['ann'] }), task('B', 4, { assigneeIds: ['bob'] })] });
    const { after } = simulate(p, { ...emptyScenario(), helpers: { A: ['bob'] } });
    // Bob's own four days still have to happen before or after he helps.
    expect(Math.max(...after.tasks.map((t) => t.earliestFinish))).toBeCloseTo(4 + 32 / 13.6);
  });
  it('leaves the original data alone', () => {
    const copy = structuredClone(northwind);
    simulate(northwind, { ...emptyScenario(), remainingHours: { 'ONB-120': 1 }, resolvedBlockerIds: ['BLK-106'] });
    expect(northwind).toEqual(copy);
  });
});

describe('recommendations', () => {
  it('only suggests changes that recover time, best first', () => {
    const list = recommend(northwind, forecastProject(northwind));
    expect(list.length).toBeGreaterThan(0);
    for (const r of list) expect(simulate(northwind, r.scenario).recoveredDays).toBe(r.recoveredDays);
    expect(list.map((r) => r.recoveredDays)).toEqual(list.map((r) => r.recoveredDays).sort((a, b) => b - a));
  });
  it('builds a plan whose claimed result matches a fresh simulation', () => {
    for (const p of [northwind, harbor]) {
      const plan = buildRecoveryPlan(p, forecastProject(p));
      expect(simulate(p, plan.scenario).after.delayDays).toBe(plan.remainingDelayDays);
    }
  });
  it('asks for a new date when the work cannot recover', () => {
    const p = snapshot({ tasks: [task('A', 20)] , people: [] });
    const plan = buildRecoveryPlan(p, forecastProject(p));
    expect(plan.steps.map((s) => s.kind)).toEqual(['renegotiate']);
    expect(plan.remainingDelayDays).toBe(10);
  });
  it('suggests nothing when on time', () => {
    expect(recommend(atlas, forecastProject(atlas))).toEqual([]);
  });
});

describe('demo projects', () => {
  it('reproduces the handoff scenario from the dependency graph', () => {
    const f = forecastProject(northwind);
    expect(f).toMatchObject({ durationDays: 10, availableDays: 6, delayDays: 4, predictedFinish: '2027-01-06', riskLevel: 'high' });
    expect(f.criticalPath).toEqual(['ONB-120', 'ONB-122', 'ONB-123']);
    expect(f.rootCauses.map((c) => c.taskId)).toEqual(['ONB-120']);
    expect(buildRecoveryPlan(northwind, f).remainingDelayDays).toBe(0);
  });
  it('covers every other state', () => {
    expect([harbor, atlas, meridian].map((p) => forecastProject(p).riskLevel)).toEqual(['critical', 'low', 'unknown']);
  });
  it('gives every risk and cause a source', () => {
    for (const p of DEMO_PROJECTS) {
      const f = forecastProject(p);
      for (const item of [...f.risks, ...f.rootCauses]) expect(item.sources.length).toBeGreaterThan(0);
    }
  });
});

describe('alerts', () => {
  it('reach the owner and the manager, and keep a stable ID', () => {
    const alerts = buildAlerts(northwind, forecastProject(northwind));
    expect(alerts.find((a) => a.alertId.includes('slip:ONB-120'))!.recipientIds).toEqual(['sam', 'maya']);
    expect(buildAlerts(northwind, forecastProject(northwind)).map((a) => a.alertId)).toEqual(alerts.map((a) => a.alertId));
    expect(new Set(alerts.map((a) => a.alertId)).size).toBe(alerts.length);
  });
  it('tell the manager when a project cannot be forecast', () => {
    expect(buildAlerts(meridian, forecastProject(meridian))).toMatchObject([{ recipientIds: ['ines'] }]);
  });
});

describe('shared forecast contract', () => {
  const module = createDeadlineImpactModule(createDemoSource(), () => '2026-12-22T09:00:00.000Z');
  it('matches the agreed shape', async () => {
    expect(await module.getForecast('proj-onboarding-portal')).toMatchObject({
      baselineDeadline: '2026-12-30', approvedDeadline: '2026-12-30', predictedCompletionDate: '2027-01-06', predictedDelayDays: 4, riskLevel: 'high',
      criticalPath: ['ONB-120', 'ONB-122', 'ONB-123'], blockedTasks: ['ONB-106'], impactedMilestones: ['Authentication ready', 'Client go-live'], generatedAt: '2026-12-22T09:00:00.000Z',
    });
  });
  it('uses nulls when there is no forecast', async () => {
    expect(await module.getForecast('proj-data-portal')).toMatchObject({ predictedCompletionDate: null, predictedDelayDays: null, riskLevel: 'unknown' });
  });
});

test('the risk register covers tasks, milestones and the project', () => {
  const { risks } = forecastProject(northwind);
  expect(risks.find((r) => r.riskId === 'project-late')).toMatchObject({ level: 'high', taskId: null, milestoneIds: [] });
  expect(risks.some((r) => r.taskId)).toBe(true);
  expect(risks.some((r) => r.riskId.startsWith('milestone:'))).toBe(true);
});
