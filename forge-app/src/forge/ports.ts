import { JIRA_FIELDS, mapDueDateChanges, mapJiraDependencies, mapJiraTask } from '../../../modules/deadline-impact/src/adapters/jira';
import type { JiraIssue, JiraMappingConfig } from '../../../modules/deadline-impact/src/adapters/jira';
import type { ProjectDataPort, ProjectConfig, ProjectSnapshot, DeadlineRecord, SourceRef } from '../shared/models';

/**
 * Forge implementation of Member 3's ProjectDataPort.
 * Jira supplies tasks, links and people. Everything Jira cannot know
 * (client, milestones, client-approved deadlines) comes from ProjectConfig in KVS.
 * Network access is injected so this file is testable without Forge.
 */
/** Search only: what the data sources need. */
export interface JiraSearch {
  searchIssues(jql: string, fields: readonly string[], expandChangelog: boolean): Promise<JiraIssue[]>;
}

export interface JiraRequester extends JiraSearch {
  listProjects(): Promise<{ key: string; name: string }[]>;
}

export interface ForgePortDeps {
  jira: JiraRequester;
  siteUrl: string;
  getConfig(projectKey: string): Promise<ProjectConfig | undefined>;
  today(): string;
}

const DEFAULT_CALENDAR = { workingWeekdays: [1, 2, 3, 4, 5], holidays: [] as string[] };

export function createForgeProjectDataPort(deps: ForgePortDeps): ProjectDataPort {
  return {
    isDemo: false,
    async listProjectIds() {
      return (await deps.jira.listProjects()).map((p) => p.key);
    },
    async loadProject(projectKey: string): Promise<Omit<ProjectSnapshot, 'commitments' | 'contributions'>> {
      const [projects, config, issues] = await Promise.all([
        deps.jira.listProjects(),
        deps.getConfig(projectKey),
        deps.jira.searchIssues(`project = "${projectKey.replace(/"/g, '')}" ORDER BY created ASC`, JIRA_FIELDS, true),
      ]);
      const mapping: JiraMappingConfig = {
        siteUrl: deps.siteUrl,
        startDateField: config?.startDateField,
        deferredStatuses: config?.deferredStatuses,
        softLinkTypes: config?.softLinkTypes,
      };
      const tasks = issues.map((i) => mapJiraTask(i, mapping));
      const idOfKey = new Map(tasks.map((t) => [t.key, t.taskId]));
      const people = new Map<string, { personId: string; name: string; team: string; hoursPerDay: number }>();
      for (const i of issues) {
        const a = i.fields.assignee;
        if (a) people.set(a.accountId, { personId: a.accountId, name: a.displayName, team: 'Unassigned team', hoursPerDay: 8 });
      }
      const configured: DeadlineRecord[] = (config?.deadlines ?? []).map((d) => ({
        date: d.date,
        recordedAt: d.recordedAt,
        approved: d.approved,
        approvedBy: d.approvedBy,
        reason: d.reason,
        source: manualSource(`deadline:${projectKey}:${d.date}`, `Deadline ${d.date}`, d.sourceUrl, d.recordedAt),
      }));
      // Jira due-date edits are proposals only; they never move the approved deadline.
      const proposals = issues.flatMap((i) => mapDueDateChanges(i, mapping));
      return {
        projectId: projectKey,
        key: projectKey,
        name: projects.find((p) => p.key === projectKey)?.name ?? projectKey,
        client: config?.client ?? '',
        managerId: config?.managerAccountId ?? '',
        asOf: deps.today(),
        isDemo: false,
        calendar: DEFAULT_CALENDAR,
        people: [...people.values()],
        tasks,
        dependencies: mapJiraDependencies(issues, mapping),
        blockers: [],
        milestones: (config?.milestones ?? []).map((m) => ({
          milestoneId: m.milestoneId,
          name: m.name,
          committedDate: m.committedDate,
          taskIds: m.taskKeys.flatMap((k) => (idOfKey.has(k) ? [idOfKey.get(k) as string] : [])),
        })),
        deadlines: [...configured, ...proposals],
      };
    },
  };
}

function manualSource(id: string, title: string, url: string, recordedAt: string): SourceRef {
  return { evidenceId: id, source: 'jira', sourceId: id, title, url, recordedAt };
}
