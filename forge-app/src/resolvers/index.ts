import Resolver from '@forge/resolver';
import { canAssignRoles, isRole, visibleModules } from '../shared/access';
import { createServices } from '../forge/services';
import { handleApi } from '../api/router';
import { estimateOpenTasks, seedDemoProject } from '../forge/seed';
import { isJiraAdmin } from '../shared/jira';
import type { Role } from '../shared/models';
import { getLastSync, getRole, setRole } from '../shared/storage';

const resolver = new Resolver();

/** One entry point for the Custom UI: the workspace's /api calls arrive here. */
resolver.define('api', async ({ payload, context }) => {
  const accountId = who(context);
  const s = svc(context);
  const role = await roleOf(accountId);
  const name = (await s.http.jira('GET', `/rest/api/3/user?accountId=${encodeURIComponent(accountId)}`)).body?.displayName ?? accountId;
  return handleApi(s, { accountId, name, role, siteUrl: String(context.siteUrl ?? '') }, { method: String(payload?.method ?? 'GET'), path: String(payload?.path ?? ''), body: payload?.body });
});

type Ctx = { accountId?: string; siteUrl?: string };
const svc = (context: Ctx) => createServices({ siteUrl: String(context.siteUrl ?? '') });
const who = (context: Ctx) => String(context.accountId ?? '');
const str = (v: unknown) => (typeof v === 'string' ? v : '');

async function roleOf(accountId: string): Promise<Role> {
  if (await isJiraAdmin()) return 'admin';
  return (await getRole(accountId)) ?? 'employee';
}
/** Managers and admins see delivery intelligence; employees see only their own work. */
async function requireManager(context: Ctx): Promise<Role> {
  const role = await roleOf(who(context));
  if (role === 'employee') throw new Error('Forbidden: managers and admins only.');
  return role;
}
async function requireAdmin(context: Ctx) {
  if (!canAssignRoles(await roleOf(who(context)))) throw new Error('Forbidden: admins only.');
}

resolver.define('getBootstrap', async ({ context }) => {
  const accountId = who(context);
  const role = await roleOf(accountId);
  const s = svc(context);
  return {
    accountId, role, modules: visibleModules(role), lastSync: (await getLastSync()) ?? null,
    projects: await s.jira.listProjects(),
  };
});

// ---- Member 2
resolver.define('getDaily', async ({ payload, context }) => {
  await requireManager(context);
  return svc(context).daily.dashboard(str(payload?.projectKey) || undefined, Number(payload?.days) || 7);
});

// ---- Member 1
resolver.define('getCommitments', async ({ context }) => {
  const role = await roleOf(who(context));
  const all = await svc(context).personal.commitments();
  return role === 'employee' ? all.filter((c) => c.assigneeId === who(context)) : all;
});
resolver.define('addMeeting', async ({ payload, context }) => {
  await requireManager(context);
  return svc(context).personal.addMeeting({
    title: str(payload?.title), date: str(payload?.date), projectId: str(payload?.projectId) || null, transcript: str(payload?.transcript),
  });
});
resolver.define('confirmCommitment', async ({ payload, context }) => {
  const p = payload ?? {};
  return svc(context).personal.confirm(str(p.commitmentId), {
    assigneeId: str(p.assigneeId) || who(context), dueDate: str(p.dueDate) || null,
    priority: (str(p.priority) || null) as never, projectId: str(p.projectId) || null,
  });
});
resolver.define('completeCommitment', async ({ payload, context }) => svc(context).personal.complete(str(payload?.commitmentId)));
resolver.define('syncCommitment', async ({ payload, context }) => svc(context).personal.syncToJira(str(payload?.commitmentId)));

// ---- Member 3
resolver.define('getForecast', async ({ payload, context }) => {
  await requireManager(context);
  return svc(context).deadlines(str(payload?.projectKey) || undefined);
});
resolver.define('getProjectConfig', async ({ payload, context }) => {
  await requireManager(context);
  return (await svc(context).config.get(str(payload?.projectKey))) ?? null;
});
resolver.define('setDeadline', async ({ payload, context }) => {
  await requireManager(context);
  const p = payload ?? {};
  return svc(context).config.setApprovedDeadline({
    projectKey: str(p.projectKey), client: str(p.client), managerAccountId: who(context), date: str(p.date),
    reason: str(p.reason), approvedBy: who(context), sourceUrl: str(p.sourceUrl),
  });
});

// ---- Member 4
resolver.define('getDrift', async ({ payload, context }) => {
  await requireManager(context);
  const s = svc(context);
  const projectKey = str(payload?.projectKey);
  return { state: await s.drift.state(projectKey), result: await s.drift.evaluate(projectKey) };
});
resolver.define('proposeBaseline', async ({ payload, context }) => {
  await requireManager(context);
  const p = payload ?? {};
  return svc(context).drift.propose({ projectKey: str(p.projectKey), title: str(p.title), text: str(p.text) });
});
resolver.define('approveBaseline', async ({ payload, context }) => {
  await requireManager(context);
  return svc(context).drift.approve({ projectKey: str(payload?.projectKey), approver: { id: who(context), displayName: str(payload?.displayName) || who(context) } });
});

// ---- Setup
resolver.define('seedDemoProject', async ({ payload, context }) => {
  await requireAdmin(context);
  const s = svc(context);
  const me = (await s.http.jira('GET', `/rest/api/3/user?accountId=${encodeURIComponent(who(context))}`)).body;
  const out = await seedDemoProject(s.http, { projectKey: str(payload?.projectKey), accountId: who(context), today: s.now().slice(0, 10), approverName: me?.displayName });
  await s.config.put(out.config);
  return { epicKey: out.epicKey, tasks: out.tasks, moved: out.moved };
});
resolver.define('estimateOpenTasks', async ({ payload, context }) => {
  await requireAdmin(context);
  return estimateOpenTasks(svc(context).http, { projectKey: str(payload?.projectKey), days: Math.min(10, Math.max(1, Number(payload?.days) || 1)) });
});
resolver.define('setRole', async ({ payload, context }) => {
  await requireAdmin(context);
  if (typeof payload?.accountId !== 'string' || !isRole(payload?.role)) throw new Error('Invalid input');
  await setRole(payload.accountId, payload.role);
  return { ok: true };
});

export const handler = resolver.getDefinitions();
