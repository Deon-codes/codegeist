import { buildContributionEvents, buildDashboardData, createDashboardQuery, normalizeSnapshot } from '../../../src/module/daily-contribution';
import type { Contribution } from '../shared/models';
import { createContributionSource } from './contribution-source';
import type { JiraSearch } from './ports';

export function createDailyService(deps: { search: JiraSearch; siteUrl: string; now: () => string }) {
  const today = () => deps.now().slice(0, 10);
  const source = (projectKey?: string) =>
    createContributionSource({ search: deps.search, siteUrl: deps.siteUrl, now: deps.now, projectKeys: projectKey ? [projectKey] : undefined });

  return {
    /** The raw snapshot Member 2's page asks for when its Live Jira source is chosen. */
    async snapshot() {
      return source().loadSnapshot({ referenceDate: today() });
    },

    /** Member 2's real dashboard engine over live Jira. */
    async dashboard(projectKey?: string, days = 7) {
      const referenceDate = today();
      const snapshot = await source(projectKey).loadSnapshot({ referenceDate });
      return buildDashboardData(snapshot, createDashboardQuery(referenceDate, days, { projectKey }));
    },

    /**
     * Member 3's ContributionPort, derived from the same Jira snapshot.
     * One record per project, employee and day. Hours and percentages are left out: Jira does not report them here.
     */
    async contributions(projectKey: string): Promise<Contribution[]> {
      const referenceDate = today();
      const snapshot = await source(projectKey).loadSnapshot({ referenceDate });
      const model = normalizeSnapshot(snapshot, referenceDate);
      const events = buildContributionEvents(model).filter((e) => e.projectKey === projectKey && e.employeeId);
      const byKey = new Map<string, Contribution>();
      for (const e of events) {
        const date = e.timestamp.slice(0, 10);
        const id = `${projectKey}:${e.employeeId}:${date}`;
        const c = byKey.get(id) ?? {
          contributionId: id, projectId: projectKey, employeeId: e.employeeId as string, jiraIssueKey: e.workItemKey,
          date, completedWork: [], blockers: [], evidenceReferences: [],
        };
        if (e.type === 'work_completed') c.completedWork.push(`${e.workItemKey} ${e.workItemTitle}`);
        if (e.evidence.sourceUrl && !c.evidenceReferences.includes(e.evidence.sourceUrl)) c.evidenceReferences.push(e.evidence.sourceUrl);
        byKey.set(id, c);
      }
      for (const entry of model.items) {
        const b = entry.blocker;
        const emp = entry.item.assigneeId;
        if (!b || !emp || entry.item.projectKey !== projectKey) continue;
        const date = referenceDate;
        const id = `${projectKey}:${emp}:${date}`;
        const c = byKey.get(id) ?? { contributionId: id, projectId: projectKey, employeeId: emp, jiraIssueKey: entry.item.key, date, completedWork: [], blockers: [], evidenceReferences: [] };
        c.blockers.push(`${entry.item.key}: ${b.reason}`);
        byKey.set(id, c);
      }
      return [...byKey.values()];
    },
  };
}
