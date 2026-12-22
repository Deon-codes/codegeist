import { expect, test } from 'vitest';
import { buildMockDashboardData } from '../../../project-drift/src/dashboard/mock-report';
import { forecastProject } from '../engine/forecast';
import { DEMO_PROJECTS } from '../fixtures/demo';
import { actionAlerts } from './alerts';

const entries = DEMO_PROJECTS.map((snapshot) => ({ snapshot, forecast: forecastProject(snapshot) }));

test('action alerts combine deadline and drift, most urgent first', async () => {
  const alerts = actionAlerts(entries, (await buildMockDashboardData()).slice(0, 1));
  expect(alerts[0]).toMatchObject({ tone: 'critical', projectId: 'proj-billing-migration', href: '#/deadline/root-cause-analysis' });
  expect(alerts.filter((a) => a.href === '#/drift').map((a) => a.title)).toEqual(['Google login has drifted from the agreed scope']);
  expect(alerts.some((a) => a.projectId === 'proj-mobile-refresh')).toBe(false);
  expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length);
});
test('works before drift data has loaded', () => {
  expect(actionAlerts(entries, []).every((a) => a.href.startsWith('#/deadline/'))).toBe(true);
});
