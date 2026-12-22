import { complete, confirm, extract, reconcileMeeting, syncJira } from '../../../modules/personal-execution/src/index.js';
import type {
  Commitment, ExtractionContext, JiraAdapter, Meeting, WorkspaceMember,
} from '../../../modules/personal-execution/src/index';
import { failed, type Http } from './http';
import type { Store } from './store';

const COMMITMENTS = 'm1:commitments';
const MEETINGS = 'm1:meetings'; // list of meeting ids
const meetingKey = (id: string) => `m1:meeting:${id}`;
const PRIORITY: Record<string, string> = { critical: 'Highest', high: 'High', medium: 'Medium', low: 'Low' };

const adf = (text: string) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: text || ' ' }] }] });

/** Member 1's extractor and reconciler, with commitments and meetings kept in Forge storage. */
export function createPersonalService(deps: { store: Store; http: Http; siteUrl: string; now: () => string }) {
  const { store, http } = deps;
  const list = async () => (await store.get<Commitment[]>(COMMITMENTS)) ?? [];

  async function members(): Promise<WorkspaceMember[]> {
    const r = await http.jira('GET', '/rest/api/3/users/search?maxResults=200');
    if (!r.ok) throw failed('Jira user list', r);
    return (r.body as { accountId: string; displayName: string; accountType?: string; active?: boolean }[])
      .filter((u) => u.accountType === 'atlassian' && u.active !== false)
      .map((u) => ({ accountId: u.accountId, name: u.displayName, active: true }));
  }

  function jiraAdapter(): JiraAdapter {
    return {
      async find(task) {
        if (!task.projectId) return [];
        const title = task.title.replace(/["\\]/g, ' ');
        const r = await http.jira('POST', '/rest/api/3/search/jql', {
          jql: `project = "${task.projectId.replace(/"/g, '')}" AND summary ~ "\\"${title}\\""`, fields: ['summary'], maxResults: 5,
        });
        if (!r.ok) throw failed('Jira lookup', r);
        return ((r.body?.issues ?? []) as { key: string; fields: { summary: string } }[])
          .filter((i) => i.fields.summary.trim().toLowerCase() === task.title.trim().toLowerCase()).map((i) => i.key);
      },
      async upsert(task, existingKey) {
        if (!task.projectId) throw new Error('Choose a project before synchronizing with Jira.');
        const fields: Record<string, unknown> = {
          summary: task.title, description: adf(task.description),
          ...(task.assigneeId ? { assignee: { accountId: task.assigneeId } } : {}),
          ...(task.dueDate ? { duedate: task.dueDate } : {}),
        };
        if (existingKey) {
          const r = await http.jira('PUT', `/rest/api/3/issue/${encodeURIComponent(existingKey)}`, { fields });
          if (!r.ok) throw failed('Jira update', r);
          return existingKey;
        }
        const create = (extra: Record<string, unknown>) => http.jira('POST', '/rest/api/3/issue', {
          fields: { project: { key: task.projectId }, issuetype: { name: 'Task' }, ...fields, ...extra },
        });
        let r = await create(task.priority ? { priority: { name: PRIORITY[task.priority] } } : {});
        // Some project screens do not carry every field: retry with the essentials rather than losing the task.
        if (r.status === 400) r = await http.jira('POST', '/rest/api/3/issue', {
          fields: { project: { key: task.projectId }, issuetype: { name: 'Task' }, summary: task.title, description: adf(task.description) },
        });
        if (!r.ok) throw failed('Jira create', r);
        return r.body.key as string;
      },
    };
  }

  return {
    members,
    commitments: list,
    async meetings(projectId?: string): Promise<Meeting[]> {
      const ids = (await store.get<string[]>(MEETINGS)) ?? [];
      const all = await Promise.all(ids.map((id) => store.get<Meeting>(meetingKey(id))));
      return all.filter((m): m is Meeting => !!m && (!projectId || m.projectId === projectId));
    },

    async addMeeting(input: { title: string; date: string; projectId: string | null; transcript: string }) {
      if (input.transcript.trim().length < 10) throw new Error('Paste the meeting transcript or notes first.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error('Meeting date must look like 2026-12-22.');
      const meetingId = `meeting-${Date.now().toString(36)}`;
      const meeting: Meeting = {
        meetingId, title: input.title.trim() || 'Meeting', date: input.date, projectId: input.projectId,
        sourceReference: `${deps.siteUrl.replace(/\/$/, '')}/ (pasted in ChronoSync)`, transcript: input.transcript,
      };
      const current = await list();
      const context: ExtractionContext = { members: await members(), priorCommitments: current };
      const incoming = extract(meeting, context);
      const merged = reconcileMeeting(current, incoming, meetingId);
      await store.set(meetingKey(meetingId), meeting);
      await store.set(MEETINGS, [...((await store.get<string[]>(MEETINGS)) ?? []), meetingId]);
      await store.set(COMMITMENTS, merged);
      return { meetingId, found: incoming.length, commitments: merged };
    },

    async confirm(commitmentId: string, details: { assigneeId: string; dueDate: string | null; priority: Commitment['priority']; projectId: string | null }) {
      const current = await list();
      const task = current.find((c) => c.commitmentId === commitmentId);
      if (!task) throw new Error('Commitment not found.');
      const updated = confirm(task, details, deps.now());
      await store.set(COMMITMENTS, current.map((c) => (c.commitmentId === commitmentId ? updated : c)));
      return updated;
    },

    async complete(commitmentId: string) {
      const current = await list();
      const task = current.find((c) => c.commitmentId === commitmentId);
      if (!task) throw new Error('Commitment not found.');
      const updated = complete(task, deps.now());
      await store.set(COMMITMENTS, current.map((c) => (c.commitmentId === commitmentId ? updated : c)));
      return updated;
    },

    /** Writes to Jira. Only call after the person clicks "Sync to Jira". */
    async syncToJira(commitmentId: string) {
      const current = await list();
      const task = current.find((c) => c.commitmentId === commitmentId);
      if (!task) throw new Error('Commitment not found.');
      const updated = await syncJira(task, jiraAdapter());
      await store.set(COMMITMENTS, current.map((c) => (c.commitmentId === commitmentId ? updated : c)));
      return updated;
    },
  };
}
