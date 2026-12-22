import { extract, reconcile } from '../../../personal-execution/src/index.js';
import { MOCK_DATASET } from '../../../project-drift/src/index';
import { DEMO_AS_OF, DEMO_MEETINGS, DEMO_PROJECTS, DEMO_SITE } from '../fixtures/demo';

/** Who leads what. Maya is only a member of the Meridian project, so the demo shows that leads see their own projects only. */
const LEADS: Record<string, string[]> = {
  'proj-onboarding-portal': ['maya'], 'proj-billing-migration': ['maya', 'ines'], 'proj-mobile-refresh': ['maya'], 'proj-data-portal': ['ines'],
};
const people = [...new Map(DEMO_PROJECTS.flatMap((p) => p.people).map((p) => [p.personId, p])).values()];
const memberships = DEMO_PROJECTS.flatMap((p) => p.people.map(({ personId }) => ({ userId: personId, projectId: p.projectId, access: LEADS[p.projectId]!.includes(personId) ? 'lead' : 'member' })));
const sourceOf = (title: string, date: string) =>
  `${title}, ${new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))}`;

/** Commitments taken from the demo meetings by Member 1's extractor, plus one assignment for each planned task. */
function commitments() {
  const members = people.map((p) => ({ accountId: p.personId, name: p.name, active: true, projectIds: memberships.filter((m) => m.userId === p.personId).map((m) => m.projectId) }));
  const recorded = new Map(DEMO_PROJECTS.flatMap((p) => p.commitments).map((c) => [c.commitmentId, c]));
  const promised = reconcile([], meetings().flatMap((m) => extract(m, { members, originEmployeeId: 'maya' }))).map((task) => {
    const known = recorded.get(task.commitmentId);
    return {
      ...task, originEmployeeId: 'maya',
      ...(known && { jiraIssueKey: known.jiraIssueKey, status: known.status, confirmationStatus: known.confirmationStatus, ...(known.jiraIssueKey && { taskId: known.jiraIssueKey }) }),
    };
  });
  const assigned = DEMO_PROJECTS.flatMap((p) => p.tasks.flatMap((t) => t.assigneeIds
    .filter((id) => !promised.some((c) => c.jiraIssueKey === t.key && c.assigneeId === id))
    .map((id) => ({
      commitmentId: `task:${p.projectId}:${t.taskId}`, taskId: t.taskId, projectId: p.projectId, jiraIssueKey: t.key, assigneeId: id, assigneeName: people.find((x) => x.personId === id)!.name,
      originEmployeeId: `project:${p.projectId}`, managedBy: LEADS[p.projectId]![0], title: t.title, description: t.title, dueDate: t.plannedFinish, priority: null, status: t.status === 'done' ? 'completed' as const : 'open' as const,
      meetingId: '', sourceReference: 'Project plan', createdAt: t.updatedAt, updatedAt: t.updatedAt, confirmationStatus: 'confirmed' as const, conflictFlags: [], history: [],
    }))));
  const blockers = DEMO_PROJECTS.flatMap((p) => p.blockers.filter((b) => !b.resolved).map((b) => ({ ...b, projectId: p.projectId })));
  // The owner of a blocked task can mark it resolved.
  return [...promised, ...assigned].map((c) => {
    const blocker = blockers.find((b) => 'taskId' in c && b.projectId === c.projectId && b.taskId === c.taskId);
    return blocker ? { ...c, blocker: { description: blocker.description, reportedAt: blocker.source.recordedAt } } : c;
  });
}
const meetings = () => DEMO_MEETINGS.map((m) => ({ ...m, sourceReference: sourceOf(m.title, m.date), isMock: true, processingStatus: 'processed' as const }));

/** Everything the server needs for demo mode. It runs in development only. */
export function serverSeed() {
  const { requirements, approvals, changeRequests, baselines, evidence } = MOCK_DATASET;
  return {
    demoLead: 'maya', demoEmployee: 'sam', memberships,
    users: people.map((p) => ({ id: p.personId, name: p.name, team: p.team, lead: Object.values(LEADS).some((ids) => ids.includes(p.personId)) })),
    shared: {
      demoDate: DEMO_AS_OF, siteUrl: DEMO_SITE, tasks: commitments(),
      projects: DEMO_PROJECTS.map(({ commitments: _, asOf: __, ...project }) => project),
      drift: { [MOCK_DATASET.project.id]: { requirements, approvals, changeRequests, baselines, evidence, checkedAt: evidence[0]!.retrievedAt } },
    },
    // A transcript belongs to the people who were in the meeting.
    meetings: Object.fromEntries(people.map((p) => [p.personId, meetings().filter((m) => m.participants.includes(p.name))])),
  };
}
