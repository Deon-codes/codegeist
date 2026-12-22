/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from 'node:crypto';
import { reconcileMeeting } from '../../../modules/personal-execution/src/index.js';
import { analyzeMeeting } from '../../../modules/personal-execution/src/analysis';
import {
  carryStatus, changeTask, cleanDate, cleanPriority, createTask, decideChange, driftView, guardIncoming, leadView, projectOf, recordProgress, todayOf,
} from '../../../modules/personal-execution/project-state.js';
import type { Role } from '../shared/models';
import { fail, mergeSharedTasks, visibleSharedTasks } from './tasks';
import { loadState, saveState, type LiveState, type Services } from './state';

export interface Caller { accountId: string; name: string; role: Role; siteUrl: string }
export interface ApiRequest { method: string; path: string; body?: any }
export interface ApiResponse { status: number; body: any }

const LEAD = 'PROJECT_LEAD';
const EMPLOYEE = 'EMPLOYEE';
const AUDIT = 'sh:audit';
const meetingsKey = (id: string) => `sh:meetings:${id}`;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const isLead = (c: Caller) => c.role === 'admin' || c.role === 'manager';
const text = (v: unknown, label: string, max = 200) => {
  if (typeof v !== 'string' || !v.trim() || v.length > max) throw fail(`${label} is required, up to ${max} characters.`);
  return v.trim();
};

/** Who the caller is on each project. Admins and managers lead every project; everyone else is a member. */
function identityOf(c: Caller, state: LiveState) {
  const projects = new Map<string, 'lead' | 'member'>(state.projects.map((p) => [p.projectId, isLead(c) ? 'lead' : 'member']));
  return { user: { id: c.accountId, name: c.name, role: isLead(c) ? LEAD : EMPLOYEE }, projects, managed: new Set(isLead(c) ? projects.keys() : []), members: state.members, sessionId: '' };
}

async function me(c: Caller, state: LiveState) {
  const id = identityOf(c, state);
  const lead = isLead(c);
  return {
    user: { id: c.accountId, name: c.name, email: '', role: id.user.role },
    workspaces: lead ? ['lead', 'employee'] : ['employee'],
    permissions: ['tasks:own', 'commitments:confirm', 'blockers:report', ...(lead ? ['tasks:manage', 'deadlines:approve', 'baselines:approve', 'people:invite', 'reports:read'] : [])],
    projects: state.projects.map((p) => ({ id: p.projectId, key: p.key, name: p.name, access: id.projects.get(p.projectId) })),
    managedProjectIds: [...id.managed], managedTeam: [], demo: false,
  };
}

async function workspace(s: Services, c: Caller, state: LiveState) {
  const id = identityOf(c, state);
  const mine = ((await s.store.get<any[]>(meetingsKey(c.accountId))) ?? []);
  const allowed = (i: any) => !i.projectId || id.projects.has(i.projectId) || !projectOf(state, i.projectId);
  const tasks = visibleSharedTasks(state.tasks, c.accountId, c.name, state.members.map((m) => ({ ...m, name: m.name }))).filter(allowed);
  const projects = state.projects.map((p) => ({ id: p.projectId, key: p.key, name: p.name }));
  const members = state.members.some((m) => m.accountId === c.accountId) ? state.members : [...state.members, { accountId: c.accountId, name: c.name, active: true }];
  return {
    employee: { accountId: c.accountId, name: c.name },
    members: members.map((m) => ({ ...m, projectIds: projects.map((p) => p.id) })),
    projects, meetings: mine.filter(allowed), tasks, siteUrl: c.siteUrl, demo: false, jiraConnected: true,
  };
}

async function audit(s: Services, c: Caller, projectId: string, action: string, target: string, details: string) {
  const list = (await s.store.get<any[]>(AUDIT)) ?? [];
  list.push({ id: `${Date.now()}-${list.length}`, at: s.now(), actorId: c.accountId, actorName: c.name, projectId, action, target, details });
  await s.store.set(AUDIT, list.slice(-150));
}

async function lead(s: Services, c: Caller, req: ApiRequest): Promise<any> {
  if (!isLead(c)) throw fail('Only project leads can use this.', 403, 'forbidden');
  const { method, path } = req;
  const now = s.now();
  const input = req.body ?? {};
  const actor = { id: c.accountId, name: c.name };

  if (path === '/api/lead/projects' && method === 'GET') {
    const state = await loadState(s, c.siteUrl, { evidence: true });
    const ids = state.projects.map((p) => p.projectId);
    const visible = { projects: ids.map((id) => leadView(state, id)), drift: Object.fromEntries(ids.flatMap((id) => { const d = driftView(state, id); return d ? [[id, d]] : []; })) };
    return { revision: hash(visible), ...visible };
  }
  if (path === '/api/lead/audit' && method === 'GET') return [...((await s.store.get<any[]>(AUDIT)) ?? [])].reverse().slice(0, 200);

  const match = /^\/api\/lead\/projects\/([\w-]+)\/(tasks|deadline|changes|invitations)(?:\/([\w.-]+))?$/.exec(path);
  if (!match) throw fail('Endpoint not found.', 404);
  const [, projectId, area, target] = match as unknown as [string, string, string, string | undefined];
  const state = await loadState(s, c.siteUrl);
  const project = projectOf(state, projectId);
  if (!project) throw fail('You do not lead this project.', 403, 'forbidden');
  const record = (action: string, item: string, details: string) => audit(s, c, projectId, action, item, details);

  if (area === 'tasks' && !target && method === 'POST') {
    const values = {
      title: text(input.title, 'A title'), assigneeId: text(input.assigneeId, 'An owner'), dueDate: cleanDate(input.dueDate, 'The due date'), priority: cleanPriority(input.priority ?? null),
      estimateHours: input.estimateHours, milestoneId: input.milestoneId, correctiveFor: input.correctiveFor === undefined ? undefined : text(input.correctiveFor, 'The criterion', 80),
    };
    if (!(typeof values.estimateHours === 'number' && values.estimateHours > 0 && values.estimateHours <= 2000)) throw fail('The estimate must be more than 0 hours.');
    const task = createTask(state, project, actor, values, now);
    await saveState(s, state);
    await record(values.correctiveFor ? 'Corrective action added' : 'Task assigned', task.key, `${values.title}, due ${values.dueDate}`);
    return { taskId: task.taskId };
  }
  if (area === 'tasks' && target && method === 'PATCH') {
    const values: any = {};
    if (input.assigneeId !== undefined) values.assigneeId = text(input.assigneeId, 'An owner');
    if (input.dueDate !== undefined) values.dueDate = cleanDate(input.dueDate, 'The due date');
    if (input.priority !== undefined) values.priority = cleanPriority(input.priority);
    const { task, changes } = changeTask(state, project, actor, target, values, now);
    await saveState(s, state);
    await record('Task changed', task.key, changes.join('; '));
    return { changes };
  }
  if (area === 'deadline' && !target && method === 'POST') {
    const date = cleanDate(input.date, 'The deadline');
    const reason = text(input.reason, 'A reason', 500);
    const current = [...project.deadlines].filter((d: any) => d.approved).at(-1)?.date ?? null;
    if (current === date) throw fail('This is already the approved deadline.');
    const config = await s.config.get(projectId);
    await s.config.setApprovedDeadline({ projectKey: projectId, client: config?.client ?? '', managerAccountId: c.accountId, date, reason, approvedBy: c.name, sourceUrl: '' });
    await record('Deadline approved', date, `${current ? `Was ${current}. ` : ''}${reason}`);
    return {};
  }
  if (area === 'changes' && target && method === 'POST') {
    if (!['approved', 'rejected'].includes(input.decision)) throw fail('Approve or reject the change.');
    const note = input.note ? text(input.note, 'The note', 500) : '';
    const version = decideChange(state, project, actor, target, input.decision, note, now);
    await saveState(s, state);
    await record(version ? 'Baseline change approved' : 'Baseline change rejected', target, `${version ? `Created baseline v${version.version}. ` : ''}${note}`.trim());
    return { version: version?.version ?? null };
  }
  if (area === 'invitations') throw fail('People join through Jira. Add them to the Jira site, and they appear here.', 409);
  throw fail('Endpoint not found.', 404);
}

async function employee(s: Services, c: Caller, req: ApiRequest): Promise<any> {
  const { method, path } = req;
  const now = s.now();
  const data = req.body ?? {};
  const state = await loadState(s, c.siteUrl);
  const identity = identityOf(c, state);
  const actor = { id: c.accountId, name: c.name };

  if (path === '/api/workspace' && method === 'GET') return workspace(s, c, state);
  if (path === '/api/workspace/revision' && method === 'GET') {
    const w = await workspace(s, c, state);
    return { revision: hash({ t: w.tasks, m: w.meetings }) };
  }
  if (path === '/api/workspace' && method === 'PUT') {
    if (!Array.isArray(data.meetings) || !Array.isArray(data.tasks)) throw fail('Invalid workspace.');
    const old = ((await s.store.get<any[]>(meetingsKey(c.accountId))) ?? []);
    const incoming = new Set(data.meetings.map((m: any) => m.meetingId));
    await s.store.set(meetingsKey(c.accountId), [...old.filter((m) => !incoming.has(m.meetingId)), ...data.meetings]);
    const before = state.tasks;
    const accepted = guardIncoming(state, data.tasks, identity);
    state.tasks = carryStatus({ ...state, tasks: mergeSharedTasks(before, accepted, c.accountId, c.name) }, before, actor, now).tasks;
    await saveState(s, state);
    return {};
  }
  if (path === '/api/workspace/meetings/process' && method === 'POST') {
    const m = data;
    if (!m || typeof m.meetingId !== 'string' || !m.meetingId || typeof m.title !== 'string' || typeof m.transcript !== 'string' || !m.transcript.trim() || typeof m.date !== 'string') throw fail('Meeting details and a transcript are required.');
    const current = await workspace(s, c, state);
    if (m.projectId && !current.projects.some((p) => p.id === m.projectId)) throw fail('Select an accessible project.', 403);
    const { externalAnalysisAuthorized: _ignored, ...meeting } = m;
    const analysis = analyzeMeeting(meeting, { members: current.members, timeZone: m.timeZone, priorCommitments: current.tasks, originEmployeeId: c.accountId } as any);
    const visible = visibleSharedTasks(state.tasks, c.accountId, c.name);
    const reconciled = reconcileMeeting(visible as any, analysis.commitments.map((t: any) => ({ ...t, originEmployeeId: c.accountId })) as any, m.meetingId) as any[];
    const ids = new Set(reconciled.map((t) => t.commitmentId));
    const retained = state.tasks.filter((t) => t.originEmployeeId !== c.accountId || ids.has(t.commitmentId));
    state.tasks = mergeSharedTasks(retained, reconciled, c.accountId, c.name);
    const processed = {
      ...meeting, summary: analysis.summary, decisions: analysis.decisions, analysisProvider: 'rules',
      processingStatus: state.tasks.some((t) => t.history.some((h: any) => h.meetingId === m.meetingId) && t.conflictFlags.length) ? 'needs-review' : 'processed',
    };
    const old = ((await s.store.get<any[]>(meetingsKey(c.accountId))) ?? []);
    await s.store.set(meetingsKey(c.accountId), [...old.filter((x) => x.meetingId !== m.meetingId), processed]);
    await saveState(s, state);
    return workspace(s, c, state);
  }
  if (path === '/api/workspace/tasks/progress' && method === 'POST') {
    recordProgress(state, actor, data, now);
    await saveState(s, state);
    return workspace(s, c, state);
  }
  throw fail('Endpoint not found.', 404);
}

/** The same routes the local ChronoSync server answers, so one frontend works in both. Jira sign-in replaces the login page. */
export async function handleApi(s: Services, c: Caller, req: ApiRequest): Promise<ApiResponse> {
  try {
    const { method, path } = req;
    if (path === '/api/auth/config') return ok({ google: false });
    if (path === '/api/auth/logout') return ok({});
    if (path === '/api/session') return ok({ configured: true, jira: true, confluence: true, googleConfigured: false, google: false, googleCalendar: false });
    if (path === '/api/auth/me') return ok(await me(c, await loadState(s, c.siteUrl)));
    if (path === '/api/daily/snapshot' && req.method === 'GET') {
      if (!isLead(c)) throw fail('Only project leads can use this.', 403, 'forbidden');
      return ok(await s.daily.snapshot());
    }
    if (path.startsWith('/api/lead/')) return ok(await lead(s, c, req));
    if (path.startsWith('/api/workspace')) return ok(await employee(s, c, req));
    // Google, notifications and the old connect flows are not part of the Forge app.
    if (method === 'GET' && (path === '/api/google/watches' || path === '/api/spaces' || path === '/api/pages')) return ok([]);
    throw fail('This is not available in the Jira app.', 404);
  } catch (error: any) {
    if (!error?.status) console.error('ChronoSync API failed:', error);
    return { status: error?.status ?? 500, body: { error: error?.status ? error.message : 'The request could not be completed.', ...(error?.code ? { code: error.code } : {}) } };
  }
}
const ok = (body: unknown): ApiResponse => ({ status: 200, body });
export { todayOf };
