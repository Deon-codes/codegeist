import type { ContributionDataProvider, ContributionSnapshot, Employee, WorkItem } from '../../../../src/shared/contracts/contribution';
import type { ProjectSnapshot, Task } from '../types/project';

const departmentOf = (team: string) => (team === 'QA' ? 'Quality' : team === 'Delivery' ? 'Delivery' : 'Engineering');

function workItem(project: ProjectSnapshot, task: Task): WorkItem {
  const started = task.actualStart && `${task.actualStart}T09:00:00`;
  const finished = task.actualFinish && `${task.actualFinish}T16:00:00`;
  const blocker = project.blockers.find((b) => b.taskId === task.taskId && !b.resolved);
  const updates = project.contributions.filter((c) => c.jiraIssueKey === task.key);
  const lastUpdate = updates.map((c) => `${c.date}T10:00:00`).sort().at(-1);
  return {
    key: task.key, title: task.title, projectKey: project.key, issueType: 'Task', team: task.team, assigneeId: task.assigneeIds[0],
    status: { todo: 'To Do', in_progress: 'In Progress', done: 'Done', deferred: 'Deferred' }[task.status],
    statusCategory: task.status === 'deferred' ? 'todo' : task.status,
    createdAt: `${(project.deadlines[0]?.recordedAt ?? task.updatedAt).slice(0, 10)}T09:00:00`,
    updatedAt: lastUpdate ?? finished ?? started ?? `${task.updatedAt.slice(0, 10)}T09:00:00`,
    dueDate: task.plannedFinish ?? undefined,
    resolvedAt: finished ?? undefined,
    statusHistory: [
      ...(started ? [{ from: 'To Do', to: 'In Progress', at: started }] : []),
      ...(finished ? [{ from: 'In Progress', to: 'Done', at: finished }] : []),
    ],
    progressUpdates: updates.map((c) => ({
      at: `${c.date}T10:00:00`, recordedBy: c.employeeId, sourceSystem: 'jira', sourceRecordId: task.key,
      summary: [...(c.completedWork.length ? [c.completedWork.join(', ')] : []), ...c.blockers].map((text) => `${text}.`).join(' ') || `${c.progressPercent ?? 0}% done.`,
    })),
    // Only recorded blockers count as blocked, as on the other pages. Task order stays in Deadline Intelligence.
    links: project.dependencies.filter((d) => d.to === task.taskId).map((d) => ({ type: d.type === 'hard' ? 'depends on' : 'preferably follows', targetKey: d.from })),
    blocked: blocker && { isBlocked: true, reason: blocker.description, blockedSince: `${blocker.source.recordedAt.slice(0, 10)}T09:00:00` },
    sourceUrl: task.source.url,
  };
}

/** Member 2's page: the same projects, people, tasks, milestones and daily updates. Deferred work is left out, as in the forecast. */
export function contributionSnapshot(projects: ProjectSnapshot[]): ContributionSnapshot {
  // People can work on more than one project, but appear once.
  const people = [...new Map(projects.flatMap((p) => p.people).map((p) => [p.personId, p])).values()];
  const employees = people.map((p): Employee => ({ id: p.personId, name: p.name, team: p.team, department: departmentOf(p.team) }));
  const isDemoData = projects.some((p) => p.isDemo);
  const today = projects[0]?.asOf ?? '';
  return {
    source: isDemoData ? 'demo' : 'chronosync', generatedAt: `${today}T10:00:00`, referenceDate: today, isDemoData,
    dataCompleteness: { complete: true, warnings: isDemoData ? [{ code: 'demo_data', message: 'Demo Data: sample records shared by every page of this workspace, not a live Jira site.' }] : [] },
    employees,
    teams: [...new Set(employees.map((e) => e.team))].map((name) => ({ name, department: departmentOf(name) })),
    projects: projects.map((p) => ({ key: p.key, name: p.name, description: `For ${p.client}`, targetDate: p.deadlines.filter((d) => d.approved).at(-1)?.date })),
    outcomes: projects.flatMap((p) => p.milestones.map((m, i) => {
      // Member 2's page puts a task in one outcome only, so it goes to its first milestone.
      const earlier = new Set(p.milestones.slice(0, i).flatMap((x) => x.taskIds));
      const tasks = p.tasks.filter((t) => m.taskIds.includes(t.taskId) && !earlier.has(t.taskId));
      return {
        id: `${p.key}:${m.milestoneId}`, title: m.name, description: `Milestone of ${p.name}`, projectKey: p.key, targetDate: m.committedDate, workItemKeys: tasks.map((t) => t.key),
        requiredTeams: [...new Set(tasks.map((t) => t.team))],
        acceptanceCriteria: tasks.map((t) => ({ id: `${m.milestoneId}:${t.key}`, label: `${t.title} is finished`, workItemKey: t.key })),
      };
    })),
    workItems: projects.flatMap((p) => p.tasks.filter((t) => t.status !== 'deferred').map((t) => workItem(p, t))),
  };
}

/** Pass a stable list: a new provider makes Member 2's page load again. */
export const contributionProvider = (projects: ProjectSnapshot[]): ContributionDataProvider => ({
  id: 'demo', label: 'ChronoSync', isDemoData: projects.some((p) => p.isDemo), loadSnapshot: async () => contributionSnapshot(projects),
});
