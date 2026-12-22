import { describe, expect, it } from 'vitest';
import { finishDateOf, startDateOf, workingDayAt, workingDaysLate, workingDaysThrough } from '../src/engine/calendar';
import { criticalPathMethod } from '../src/engine/criticalPath';
import { buildGraph, downstreamOf, findCycle, topologicalSort } from '../src/engine/dependencyGraph';
import { scheduleWork, type WorkItem } from '../src/engine/scheduler';

const cal = { workingWeekdays: [1, 2, 3, 4, 5], holidays: ['2026-12-25', '2027-01-01'] };
const edges = (...pairs: string[]) => pairs.map((p) => ({ from: p[0]!, to: p[1]! }));
const item = (id: string, duration: number, extra: Partial<WorkItem> = {}): WorkItem => ({
  id, duration, release: 0, people: [], inProgress: false, prioritised: false, ...extra,
});

describe('working-day calendar', () => {
  it('counts through a deadline, skipping weekends and holidays', () => {
    expect(workingDaysThrough('2026-12-22', '2026-12-30', cal)).toBe(6);
    expect(workingDaysThrough('2026-12-22', '2026-12-21', cal)).toBe(0);
  });
  it('turns offsets into dates', () => {
    expect(finishDateOf('2026-12-22', 10, cal)).toBe('2027-01-06');
    expect(finishDateOf('2026-12-22', 0.5, cal)).toBe('2026-12-22');
    expect(startDateOf('2026-12-22', 4, cal)).toBe('2026-12-29');
    expect(workingDayAt('2026-12-26', 0, cal)).toBe('2026-12-28');
  });
  it('ignores floating-point noise when rounding up', () => {
    expect(finishDateOf('2026-12-21', 0.1 + 0.2 + 2.7, cal)).toBe('2026-12-23');
  });
  it('measures lateness in both directions', () => {
    expect(workingDaysLate('2026-12-30', '2027-01-06', cal)).toBe(4);
    expect(workingDaysLate('2026-12-24', '2026-12-22', cal)).toBe(-2);
    expect(workingDaysLate('2026-12-25', '2026-12-24', cal)).toBe(0);
  });
  it('refuses invalid dates and empty calendars', () => {
    expect(() => workingDaysThrough('2026-02-30', '2026-03-01', cal)).toThrow('Invalid date');
    expect(() => workingDayAt('2026-12-22', 1, { workingWeekdays: [], holidays: [] })).toThrow('no working days');
  });
});

describe('dependency graph', () => {
  it('sorts tasks after their prerequisites', () => {
    const { order, hasCycle } = topologicalSort(buildGraph(['C', 'B', 'A'], edges('AB', 'BC')));
    expect(order).toEqual(['A', 'B', 'C']);
    expect(hasCycle).toBe(false);
  });
  it('names the tasks in a cycle, not the ones behind it', () => {
    const cycle = findCycle(buildGraph(['A', 'B', 'C', 'D'], edges('AB', 'BC', 'CB', 'CD')))!;
    expect(cycle[0]).toBe(cycle.at(-1));
    expect(new Set(cycle)).toEqual(new Set(['B', 'C']));
  });
  it('finds everything downstream', () => {
    expect(downstreamOf(buildGraph(['A', 'B', 'C', 'D'], edges('AB', 'BC')), 'A')).toEqual(['B', 'C']);
  });
});

describe('critical path method', () => {
  // A(3) -> B(2) -> D(2) and A -> C(4) -> D: the path is A, C, D = 9 days.
  const graph = buildGraph(['A', 'B', 'C', 'D'], edges('AB', 'AC', 'BD', 'CD'));
  const durations = new Map([['A', 3], ['B', 2], ['C', 4], ['D', 2]]);

  it('matches a hand-worked network', () => {
    const { duration, timings } = criticalPathMethod(graph, durations);
    expect(duration).toBe(9);
    expect(timings.get('B')).toMatchObject({ earliestStart: 3, earliestFinish: 5, latestStart: 5, latestFinish: 7, slack: 2, isCritical: false });
    expect(['A', 'C', 'D'].every((id) => timings.get(id)!.isCritical)).toBe(true);
  });
  it('absorbs a slip within slack and passes on the rest', () => {
    const withB = (days: number) => criticalPathMethod(graph, new Map(durations).set('B', days)).duration;
    expect(withB(4)).toBe(9);
    expect(withB(5)).toBe(10);
  });
  it('refuses a circular graph', () => {
    expect(() => criticalPathMethod(buildGraph(['A', 'B'], edges('AB', 'BA')), durations)).toThrow('circular');
  });
});

describe('one task per person at a time', () => {
  it('runs a shared person in sequence, so slack and criticality change', () => {
    const { constrained, unconstrained, waitsFor } = scheduleWork([item('A', 3, { people: ['ann'] }), item('B', 2, { people: ['ann'] })], []);
    expect(unconstrained.duration).toBe(3);
    expect(constrained.duration).toBe(5);
    expect(constrained.timings.get('B')!.isCritical).toBe(true);
    expect(waitsFor.get('B')).toEqual({ kind: 'person', id: 'A' });
  });
  it('orders by manager priority, then started work, then least room to slip', () => {
    const run = (b: Partial<WorkItem>) =>
      scheduleWork([item('A', 3, { people: ['ann'], inProgress: true }), item('B', 2, { people: ['ann'], ...b })], []).constrained.timings.get('B')!.earliestStart;
    expect(run({})).toBe(3);
    expect(run({ prioritised: true })).toBe(0);
  });
  it('waits for a blocker to clear and lets the person work meanwhile', () => {
    const { constrained, waitsFor } = scheduleWork([item('A', 1, { people: ['ann'], release: 4 }), item('B', 2, { people: ['ann'] })], []);
    expect(constrained.timings.get('B')!.earliestStart).toBe(0);
    expect(constrained.timings.get('A')!.earliestStart).toBe(4);
    expect(waitsFor.get('A')!.kind).toBe('blocker');
  });
  it('holds these rules on 300 random projects', () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let run = 0; run < 300; run += 1) {
      const ids = Array.from({ length: 2 + Math.floor(random() * 9) }, (_, i) => `T${i}`);
      const links = ids.flatMap((to, i) => ids.slice(0, i).filter(() => random() < 0.25).map((from) => ({ from, to })));
      const items = ids.map((id) => item(id, Math.floor(random() * 5), {
        release: random() < 0.2 ? Math.floor(random() * 6) : 0,
        people: ['ann', 'bob', 'cy'].filter(() => random() < 0.4),
        inProgress: random() < 0.3,
      }));
      const { constrained, unconstrained } = scheduleWork(items, links);
      const at = (id: string) => constrained.timings.get(id)!;
      expect(constrained.duration).toBeGreaterThanOrEqual(unconstrained.duration);
      for (const { from, to } of links) expect(at(to).earliestStart).toBeGreaterThanOrEqual(at(from).earliestFinish);
      for (const a of items) {
        expect(at(a.id).earliestStart).toBeGreaterThanOrEqual(a.release);
        expect(at(a.id).slack).toBeGreaterThanOrEqual(0);
        for (const b of items) {
          if (a.id >= b.id || !a.duration || !b.duration || !a.people.some((p) => b.people.includes(p))) continue;
          const apart = at(a.id).earliestFinish <= at(b.id).earliestStart || at(b.id).earliestFinish <= at(a.id).earliestStart;
          expect(apart).toBe(true);
        }
      }
    }
  });
});
