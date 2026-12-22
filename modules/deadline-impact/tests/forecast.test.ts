import { describe, expect, it } from 'vitest';
import { cascadeOf, forecastProject } from '../src/engine/forecast';
import type { Contribution } from '../src/types/shared';
import { dep, snapshot, source, task } from './helpers';

const update = (extra: Partial<Contribution>): Contribution => ({
  contributionId: 'C1', projectId: 'P', employeeId: 'ann', jiraIssueKey: 'A', date: '2026-01-04', completedWork: [], blockers: [], evidenceReferences: [], ...extra,
});
const of = (f: ReturnType<typeof forecastProject>, key: string) => f.tasks.find((t) => t.task.key === key)!;
const issue = (f: ReturnType<typeof forecastProject>, id: string) => f.dataIssues.find((i) => i.issueId === id);

describe('completion forecast', () => {
  it('is on time when the work fits', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 3), task('B', 2)], dependencies: [dep('A', 'B')] }));
    expect(f).toMatchObject({ status: 'ok', predictedFinish: '2026-01-09', delayDays: 0, availableDays: 10, riskLevel: 'low', criticalPath: ['A', 'B'] });
  });
  it.each([[9, 0, 'medium'], [10, 0, 'medium'], [11, 1, 'high'], [15, 5, 'high'], [16, 6, 'critical']])(
    '%i days of work in 10 gives %i days late, %s risk', (days, delay, level) => {
      expect(forecastProject(snapshot({ tasks: [task('A', days)] }))).toMatchObject({ delayDays: delay, riskLevel: level });
    });
  it('counts delay from a deadline that has already passed', () => {
    const f = forecastProject(snapshot({ asOf: '2026-01-19', tasks: [task('A', 2)] }));
    expect(f).toMatchObject({ predictedFinish: '2026-01-20', delayDays: 2, availableDays: 0 });
  });
  it('uses actual dates for a finished project', () => {
    const f = forecastProject(snapshot({ asOf: '2026-03-02', tasks: [task('A', 2, { status: 'done', actualFinish: '2026-01-14' })] }));
    expect(f).toMatchObject({ predictedFinish: '2026-01-14', delayDays: 0, riskLevel: 'low', criticalPath: [] });
  });
  it('shows what limited capacity costs', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 6, { assigneeIds: ['ann'] }), task('B', 6, { assigneeIds: ['ann'] })] }));
    expect(f).toMatchObject({ predictedFinish: '2026-01-20', unlimitedCapacityFinish: '2026-01-12', delayDays: 2 });
  });
  it('does not change its input', () => {
    const input = snapshot({ tasks: [task('A', 3)] });
    const copy = structuredClone(input);
    forecastProject(input);
    expect(input).toEqual(copy);
  });
});

describe('remaining effort', () => {
  const inProgress = (extra = {}) => task('A', 10, { status: 'in_progress', remainingHours: 40, updatedAt: '2026-01-02T00:00:00.000Z', ...extra });
  it('takes the newer of Jira and the daily update', () => {
    const run = (date: string) => of(forecastProject(snapshot({ tasks: [inProgress()], contributions: [update({ date, remainingEffortHours: 16 })] })), 'A');
    expect(run('2026-01-04')).toMatchObject({ remainingHours: 16, effortBasis: 'contribution' });
    expect(run('2026-01-01')).toMatchObject({ remainingHours: 40, effortBasis: 'jira_remaining' });
  });
  it('ignores updates dated after the forecast', () => {
    const f = forecastProject(snapshot({ tasks: [inProgress()], contributions: [update({ date: '2026-01-09', remainingEffortHours: 0 })] }));
    expect(of(f, 'A').remainingHours).toBe(40);
  });
  it('falls back to estimate and progress', () => {
    expect(of(forecastProject(snapshot({ tasks: [inProgress({ remainingHours: null, progressPercent: 75 })] })), 'A')).toMatchObject({ remainingHours: 20, effortBasis: 'progress' });
  });
  it('scales estimates, but not reported hours, by past velocity', () => {
    const done = ['X', 'Y', 'Z'].map((k) => task(k, 1, { status: 'done', spentHours: 12, actualFinish: '2026-01-02' }));
    const f = forecastProject(snapshot({ tasks: [...done, task('A', 2), task('B', 9, { remainingHours: 8, status: 'in_progress' })] }));
    expect(f.velocity).toEqual({ factor: 1.5, sampleSize: 3 });
    expect(of(f, 'A').remainingHours).toBe(24);
    expect(of(f, 'B').remainingHours).toBe(8);
  });
  it('shares a task between two people at 85% efficiency', () => {
    expect(of(forecastProject(snapshot({ tasks: [task('A', 10, { assigneeIds: ['ann', 'bob'] })] })), 'A').durationDays).toBeCloseTo(80 / 13.6);
  });
});

describe('incomplete data', () => {
  it('refuses to date a circular plan', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 1), task('B', 1)], dependencies: [dep('A', 'B'), dep('B', 'A')] }));
    expect(f).toMatchObject({ status: 'insufficient_data', predictedFinish: null, delayDays: null, riskLevel: 'unknown' });
    expect(f.riskReason).toContain('Circular dependency');
  });
  it('uses a typical size for a few missing estimates and says so', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 1), task('B', 2), task('C', 3), task('D', null)] }));
    expect(of(f, 'D')).toMatchObject({ effortBasis: 'assumed', remainingHours: 16 });
    expect(issue(f, 'missing-estimates')!.severity).toBe('note');
  });
  it('gives no date when too many estimates are missing', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 1), task('B', 2), task('C', 3), task('D', null), task('E', null)] }));
    expect(f).toMatchObject({ status: 'insufficient_data', predictedFinish: null });
  });
  it('reports a date but no delay without an approved deadline', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 1)], deadlines: [] }));
    expect(f).toMatchObject({ status: 'insufficient_data', predictedFinish: '2026-01-05', delayDays: null, riskLevel: 'unknown' });
  });
  it('handles an empty project', () => {
    expect(forecastProject(snapshot())).toMatchObject({ status: 'insufficient_data', riskLevel: 'unknown' });
  });
  it('leaves deferred work out and flags it', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 1), task('B', 50, { status: 'deferred' })], dependencies: [dep('B', 'A')] }));
    expect(f.predictedFinish).toBe('2026-01-05');
    expect(issue(f, 'deferred')).toBeDefined();
  });
  it('treats an undated blocker on critical work as medium risk', () => {
    const blockers = [{ blockerId: 'X', taskId: 'A', description: 'Waiting.', ownerName: 'Z', expectedResolution: null, resolved: false, source: source('A') }];
    expect(forecastProject(snapshot({ tasks: [task('A', 1)], blockers })).riskLevel).toBe('medium');
  });
});

describe('deadline revisions', () => {
  const [first] = snapshot().deadlines;
  const later = (approved: boolean) => ({ ...first!, date: '2026-01-23', recordedAt: '2025-12-20T00:00:00.000Z', approved });
  it('keeps the baseline and measures against the latest approved date', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 12)], deadlines: [later(true), first!] }));
    expect(f).toMatchObject({ baselineDeadline: '2026-01-16', approvedDeadline: '2026-01-23', delayDays: 0, proposedDeadline: null });
  });
  it('shows an unapproved date without using it', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 12)], deadlines: [first!, later(false)] }));
    expect(f).toMatchObject({ approvedDeadline: '2026-01-16', proposedDeadline: '2026-01-23', delayDays: 2 });
  });
});

describe('causes and cascading impact', () => {
  const late = snapshot({
    tasks: [
      task('A', 5, { status: 'in_progress', plannedStart: '2025-12-29', plannedFinish: '2026-01-06' }),
      task('B', 2, { plannedStart: '2026-01-07', plannedFinish: '2026-01-08' }),
      task('C', 1, { plannedStart: '2026-01-07', plannedFinish: '2026-01-14' }),
    ],
    dependencies: [dep('A', 'B')],
  });
  it('blames the task that slipped, not the ones it pushed', () => {
    const f = forecastProject(late);
    expect(of(f, 'A')).toMatchObject({ varianceDays: 3, ownSlipDays: 3 });
    expect(of(f, 'B')).toMatchObject({ varianceDays: 3, ownSlipDays: 0 });
    expect(f.rootCauses).toHaveLength(1);
    expect(f.rootCauses[0]).toMatchObject({ kind: 'behind_plan', taskId: 'A', slipDays: 3, downstreamTaskIds: ['B'] });
    expect(f.rootCauses[0]!.sources.length).toBeGreaterThan(0);
  });
  it('does not count inherited lateness again when one person does both tasks', () => {
    const f = forecastProject(snapshot({
      tasks: [
        task('A', 5, { status: 'in_progress', assigneeIds: ['ann'], plannedFinish: '2026-01-06' }),
        task('B', 5, { assigneeIds: ['ann'], plannedFinish: '2026-01-09' }),
      ],
    }));
    expect(of(f, 'B')).toMatchObject({ varianceDays: 5, ownSlipDays: 2 });
    expect(f.rootCauses.map((c) => c.kind)).toEqual(['behind_plan', 'capacity']);
  });
  it('passes on only the slip that exceeds slack', () => {
    const f = forecastProject(late);
    expect(cascadeOf(late, f, 'A', 2)).toMatchObject({ projectDays: 2, moved: [{ taskId: 'A', days: 2 }, { taskId: 'B', days: 2 }] });
    expect(cascadeOf(late, f, 'C', 4)!.projectDays).toBe(0);
  });
  it('compares progress with plan', () => {
    const f = forecastProject(snapshot({ tasks: [task('A', 10, { status: 'in_progress', progressPercent: 20, plannedStart: '2025-12-29', plannedFinish: '2026-01-09' })] }));
    expect(f.variance).toMatchObject({ actualPercent: 20, plannedPercent: 50, points: -30 });
  });
});
