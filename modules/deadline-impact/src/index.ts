/** Public API of the Deadline Impact Engine. */
export { DeadlineIntelligence } from './DeadlineIntelligence';
export type * from './types/shared';
export type * from './types/project';
export type * from './types/forecast';
export type * from './adapters/ports';
export { createSnapshotSource } from './adapters/ports';
export { JIRA_FIELDS, mapDueDateChanges, mapJiraDependencies, mapJiraTask } from './adapters/jira';
export type { JiraIssue, JiraMappingConfig } from './adapters/jira';
export { createDeadlineImpactModule, toDeliveryForecast } from './services/deliveryForecast';
export { cascadeOf, forecastProject } from './engine/forecast';
export { emptyScenario, simulate } from './engine/simulator';
export { buildRecoveryPlan, recommend } from './engine/recommendations';
export { buildAlerts } from './engine/alerts';
export { explainForecast } from './engine/explain';
export { createDemoSource } from './fixtures/demo';
