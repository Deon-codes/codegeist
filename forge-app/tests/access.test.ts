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

describe('registry (mock providers)', () => {
  it('returns data for every module and filters by project', async () => {
    for (const m of MODULE_IDS) {
      expect((await getSnapshot(m, { accountId: 'a' })).length).toBeGreaterThan(0);
      expect(await getSnapshot(m, { accountId: 'a', projectKey: 'NOPE' })).toEqual([]);
    }
  });
  it('every derived insight carries sources', async () => {
    for (const m of MODULE_IDS) {
      for (const row of (await getSnapshot(m, { accountId: 'a' })) as { sources: unknown[] }[]) {
        expect(row.sources.length).toBeGreaterThan(0);
      }
    }
  });
});
