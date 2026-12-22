import Resolver from '@forge/resolver';
import { canAccess, canAssignRoles, isRole, visibleModules } from '../shared/access';
import { isJiraAdmin } from '../shared/jira';
import { createJiraRequester } from '../forge/jira-requester';
import { createDeadlineProvider } from '../forge/providers';
import { MODULE_IDS, type ModuleId, type Role } from '../shared/models';
import { getSnapshot } from '../shared/registry';
import { getLastSync, getProjectConfig, getRole, setRole } from '../shared/storage';

const resolver = new Resolver();

async function roleOf(accountId: string): Promise<Role> {
  if (await isJiraAdmin()) return 'admin';
  return (await getRole(accountId)) ?? 'employee';
}

resolver.define('getBootstrap', async ({ context }) => {
  const accountId = context.accountId as string;
  const role = await roleOf(accountId);
  return { accountId, role, modules: visibleModules(role), lastSync: (await getLastSync()) ?? null };
});

resolver.define('getModuleSnapshot', async ({ payload, context }) => {
  const accountId = context.accountId as string;
  const id = payload?.module as ModuleId;
  if (!MODULE_IDS.includes(id)) throw new Error('Unknown module');
  const role = await roleOf(accountId);
  if (!canAccess(role, id)) throw new Error('Forbidden');
  // Employees only ever see their own commitments.
  const projectKey = payload?.projectKey as string | undefined;
  if (id === 'deadline-impact' && payload?.live === true) {
    // Live Jira data. Only when explicitly requested; the default stays demo data.
    const siteUrl = String(context.siteUrl ?? '');
    const provide = createDeadlineProvider({
      jira: createJiraRequester('user'), siteUrl, getConfig: getProjectConfig,
      today: () => new Date().toISOString().slice(0, 10),
    });
    return provide(projectKey);
  }
  const data = await getSnapshot(id, { accountId, projectKey });
  if (id === 'personal-execution' && role === 'employee') {
    // Employees only see commitments assigned to them (demo data uses its own demo ids).
    return (data as { assigneeId: string | null }[]).filter((c) => c.assigneeId === accountId);
  }
  return data;
});

resolver.define('setRole', async ({ payload, context }) => {
  const caller = await roleOf(context.accountId as string);
  if (!canAssignRoles(caller)) throw new Error('Forbidden');
  if (typeof payload?.accountId !== 'string' || !isRole(payload?.role)) throw new Error('Invalid input');
  await setRole(payload.accountId, payload.role);
  return { ok: true };
});

export const handler = resolver.getDefinitions();
