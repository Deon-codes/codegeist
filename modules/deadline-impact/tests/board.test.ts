import { describe, expect, test } from 'vitest';
import { mondayOf, packRows, weeksOfMonth, workSpan } from '../src/engine/board';
import { forecastProject } from '../src/engine/forecast';
import { DEMO_PROJECTS } from '../src/fixtures/demo';

describe('schedule board', () => {
  test('weeks start on Monday, including from a Sunday', () => {
    expect(mondayOf('2026-12-22')).toBe('2026-12-21');
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2026-12-21')).toBe('2026-12-21');
  });
  test('a month includes every week that touches it, across a new year', () => {
    expect(weeksOfMonth('2026-12-22')).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
    expect(weeksOfMonth('2027-01-15').at(0)).toBe('2026-12-28');
  });
  test('cards share a row only when their days do not overlap', () => {
    const packed = packRows([
      { id: 'c', from: '2026-12-24', to: '2026-12-25' },
      { id: 'a', from: '2026-12-21', to: '2026-12-23' },
      { id: 'b', from: '2026-12-23', to: '2026-12-24' },
    ]);
    expect(packed.map((p) => [p.id, p.row])).toEqual([['a', 0], ['b', 1], ['c', 0]]);
  });
  test('a started task runs from its actual start to its forecast finish', () => {
    const northwind = DEMO_PROJECTS.find((p) => p.projectId === 'proj-onboarding-portal')!;
    const spans = Object.fromEntries(forecastProject(northwind).tasks.map((t) => [t.task.key, workSpan(t)]));
    expect(spans['ONB-120']).toEqual({ from: '2026-12-08', to: '2026-12-28' });
    expect(spans['ONB-123']).toEqual({ from: '2027-01-04', to: '2027-01-06' });
  });
});
