import { expect, test } from 'vitest';
import { buildDashboardData, createDashboardQuery } from '../../../../src/module/daily-contribution';
import { MOCK_DATASET } from '../../../project-drift/src/index';
import { forecastProject } from '../engine/forecast';
import { buildRecoveryPlan } from '../engine/recommendations';
import { DEMO_AS_OF, DEMO_PROJECTS } from '../fixtures/demo';
import { contributionSnapshot } from './contributions';

const tasks = DEMO_PROJECTS.flatMap((p) => p.tasks);

test('Daily Contributions uses the same projects, people, tasks and blockers', () => {
  const data = buildDashboardData(contributionSnapshot(DEMO_PROJECTS), createDashboardQuery(DEMO_AS_OF, 7, { projectKey: 'all', team: 'all', employeeId: 'all' }));
  expect(data.projects.map((p) => p.project.name)).toEqual(DEMO_PROJECTS.map((p) => p.name));
  expect(data.overview.activeBlockers).toBe(DEMO_PROJECTS.flatMap((p) => p.blockers).filter((b) => !b.resolved).length);
  expect(contributionSnapshot(DEMO_PROJECTS).workItems.map((w) => w.key)).toEqual(tasks.filter((t) => t.status !== 'deferred').map((t) => t.key));
  expect(data.overview.totalCompleted).toBeGreaterThan(0);
  // The Slack notification, which nobody asked for, is the only task outside a milestone.
  expect(data.overview.dataGaps.map((g) => g.code)).toEqual(['unmapped_work_items']);
});

test('every Northwind issue in the drift evidence is a task here, with the same title', () => {
  const issues = MOCK_DATASET.evidence.filter((e) => e.source === 'jira');
  expect(issues.length).toBeGreaterThan(0);
  for (const issue of issues) expect(tasks.find((t) => t.key === issue.sourceId)?.title).toBe(issue.title);
});

test('a new project without any work opens on every page', () => {
  const empty = { ...DEMO_PROJECTS[0]!, tasks: [], people: [], dependencies: [], blockers: [], milestones: [], deadlines: [], commitments: [], contributions: [], isDemo: false };
  const forecast = forecastProject(empty);
  expect(forecast.predictedFinish).toBeNull();
  expect(buildRecoveryPlan(empty, forecast).steps).toEqual([]);
  expect(contributionSnapshot([empty])).toMatchObject({ isDemoData: false, workItems: [] });
});
