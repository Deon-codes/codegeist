import { describe, expect, it } from 'vitest';
import { canAccess, canAssignRoles, isRole, visibleModules } from '../src/shared/access';
import { MODULE_IDS } from '../src/shared/models';
import { getSnapshot } from '../src/shared/registry';

describe('access', () => {
  it('employees see only personal-execution', () => {
    expect(visibleModules('employee')).toEqual(['personal-execution']);
    expect(canAccess('employee', 'project-drift')).toBe(false);
  });
  it('managers and admins see every module', () => {
    for (const r of ['manager', 'admin'] as const) for (const m of MODULE_IDS) expect(canAccess(r, m)).toBe(true);
  });
  it('only admins assign roles', () => {
    expect(canAssignRoles('admin')).toBe(true);
    expect(canAssignRoles('manager')).toBe(false);
  });
  it('validates roles', () => {
    expect(isRole('admin')).toBe(true);
    expect(isRole('root')).toBe(false);
  });
});

describe('default providers use the modules\' own fixtures', () => {
  it('every module returns data', async () => {
    for (const m of MODULE_IDS) expect((await getSnapshot(m, { accountId: 'a' })).length).toBeGreaterThan(0);
  });
  it('filters by project and returns nothing for an unknown project', async () => {
    for (const m of MODULE_IDS) expect(await getSnapshot(m, { accountId: 'a', projectKey: 'NOPE' })).toEqual([]);
  });
  it('drift findings and forecasts carry evidence', async () => {
    const drift = await getSnapshot('project-drift', { accountId: 'a' });
    expect(drift.every((f) => f.rationale.length > 0 && Array.isArray(f.sources))).toBe(true);
    const fc = await getSnapshot('deadline-impact', { accountId: 'a' });
    expect(fc.every((f) => f.approvedDeadline && f.generatedAt)).toBe(true);
  });
});
