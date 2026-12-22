/* eslint-disable @typescript-eslint/no-explicit-any */
import { createForgeProjectDataPort } from '../forge/ports';
import type { createServices } from '../forge/services';

export type Services = ReturnType<typeof createServices>;

/** What ChronoSync keeps for a project on top of what Jira says. */
interface Overlay { tasks: any[]; patches: Record<string, any>; blockers: any[]; contributions: any[]; milestoneAdds: Record<string, string[]> }
const PATCHED = ['status', 'actualStart', 'actualFinish', 'remainingHours', 'progressPercent', 'plannedStart', 'plannedFinish', 'assigneeIds', 'team', 'spentHours', 'updatedAt'];
const ovKey = (k: string) => `ov:${k}`;
export const TASKS = 'sh:tasks';
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export interface LiveState { tasks: any[]; projects: any[]; drift: Record<string, any>; siteUrl: string; members: any[]; _base: Record<string, any[]> }

/** The same shared record the local server keeps in a file, built from live Jira and Forge storage. */
export async function loadState(s: Services, siteUrl: string, opts: { evidence?: boolean } = {}): Promise<LiveState> {
  const port = createForgeProjectDataPort({ jira: s.jira, siteUrl, getConfig: s.config.get, today: () => s.now().slice(0, 10) });
  const keys = (await port.listProjectIds()).slice(0, 12);
  const roster = await s.personal.members();
  const projects: any[] = []; const base: Record<string, any[]> = {};
  for (const key of keys) {
    const p: any = await port.loadProject(key);
    const ov = (await s.store.get<Overlay>(ovKey(key))) ?? { tasks: [], patches: {}, blockers: [], contributions: [], milestoneAdds: {} };
    base[key] = clone(p.tasks);
    p.people = roster.map((m) => ({ personId: m.accountId, name: m.name, team: 'Team', hoursPerDay: 8 }));
    for (const t of p.tasks) {
      const patch = ov.patches[t.taskId];
      if (patch && String(patch.updatedAt ?? '') >= String(t.updatedAt ?? '')) Object.assign(t, patch);
    }
    p.tasks.push(...ov.tasks);
    p.blockers = ov.blockers; p.contributions = ov.contributions; p.deadlines = p.deadlines ?? [];
    for (const m of p.milestones ?? []) m.taskIds = [...new Set([...(m.taskIds ?? []), ...(ov.milestoneAdds[m.milestoneId] ?? [])])];
    projects.push(p);
  }
  const tasks: any[] = (await s.store.get<any[]>(TASKS)) ?? [];
  // Every planned task with an owner is an assignment that owner sees.
  for (const p of projects) for (const t of p.tasks) {
    const id = `task:${p.projectId}:${t.taskId}`;
    const owner = t.assigneeIds?.[0];
    if (!owner || tasks.some((c) => c.commitmentId === id || (c.taskId === t.taskId && c.projectId === p.projectId))) continue;
    tasks.push({
      commitmentId: id, taskId: t.taskId, projectId: p.projectId, jiraIssueKey: t.source?.source === 'jira' ? t.key : null, assigneeId: owner,
      assigneeName: roster.find((m) => m.accountId === owner)?.name ?? owner, originEmployeeId: `project:${p.projectId}`, managedBy: p.managerId || undefined,
      title: t.title, description: t.title, dueDate: t.plannedFinish ?? null, priority: null, status: t.status === 'done' ? 'completed' : 'open',
      meetingId: '', sourceReference: 'Jira', createdAt: t.updatedAt, updatedAt: t.updatedAt, confirmationStatus: 'confirmed', conflictFlags: [], history: [],
    });
  }
  const drift: Record<string, any> = {};
  for (const p of projects) {
    const d: any = await s.drift.load(p.projectId);
    if (d.baselines.length === 0) continue;
    const live = opts.evidence ? await s.drift.liveEvidence(p.projectId).catch(() => []) : [];
    drift[p.projectId] = {
      requirements: d.requirements, approvals: d.approvals, changeRequests: d.changeRequests, baselines: d.baselines,
      evidence: [...live, ...d.evidence], checkedAt: s.now(),
    };
  }
  return { tasks, projects, drift, siteUrl, members: roster, _base: base };
}

/** Writes back what changed. Live Jira and Confluence evidence is never stored, only what ChronoSync recorded itself. */
export async function saveState(s: Services, state: LiveState): Promise<void> {
  await s.store.set(TASKS, state.tasks.filter((t: any) => !t.commitmentId.startsWith('task:') || t.confirmationStatus !== 'confirmed' || t.managedBy || t.status === 'completed' || t.history?.length || t.progressPercent != null || t.blocker));
  for (const p of state.projects) {
    const baseTasks = state._base[p.projectId] ?? [];
    const jiraIds = new Set(baseTasks.map((t: any) => t.taskId));
    const patches: Record<string, any> = {};
    for (const t of p.tasks) {
      if (!jiraIds.has(t.taskId)) continue;
      const before = baseTasks.find((b: any) => b.taskId === t.taskId);
      const diff = Object.fromEntries(PATCHED.filter((f) => JSON.stringify(t[f]) !== JSON.stringify(before?.[f])).map((f) => [f, t[f]]));
      if (Object.keys(diff).length) patches[t.taskId] = { ...diff, updatedAt: t.updatedAt ?? s.now() };
    }
    const milestoneAdds: Record<string, string[]> = {};
    const config = await s.config.get(p.projectId);
    for (const m of p.milestones ?? []) {
      const original = new Set(config?.milestones.find((x) => x.milestoneId === m.milestoneId)?.taskKeys ?? []);
      const added = (m.taskIds ?? []).filter((id: string) => !original.has(id) && !jiraIds.has(id));
      if (added.length) milestoneAdds[m.milestoneId] = added;
    }
    await s.store.set(ovKey(p.projectId), { tasks: p.tasks.filter((t: any) => !jiraIds.has(t.taskId)), patches, blockers: p.blockers, contributions: p.contributions, milestoneAdds } satisfies Overlay);
  }
  for (const [projectId, d] of Object.entries<any>(state.drift)) {
    const old: any = await s.drift.load(projectId);
    await s.drift.save(projectId, {
      ...old, approvals: d.approvals, changeRequests: d.changeRequests, baselines: d.baselines, requirements: d.requirements,
      evidence: (d.evidence as any[]).filter((e) => String(e.id).startsWith('EV-')),
    });
  }
}
