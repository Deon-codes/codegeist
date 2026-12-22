import type { Alert, ProjectForecast } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';

/**
 * Alerts for the people who can act: task owners plus the project manager.
 * IDs include the forecast date, so a changed forecast raises a new alert while
 * an unchanged one stays acknowledged.
 */
export function buildAlerts(snapshot: ProjectSnapshot, forecast: ProjectForecast): Alert[] {
  if (forecast.status === 'insufficient_data') {
    return [{
      alertId: `${snapshot.projectId}:no-forecast:${forecast.riskReason}`,
      level: 'medium',
      title: `${snapshot.name} cannot be forecast`,
      message: forecast.riskReason,
      recipientIds: [snapshot.managerId],
      taskId: null,
      sources: [],
    }];
  }
  return forecast.risks.flatMap((risk): Alert[] =>
    risk.level === 'low'
      ? []
      : [{
          alertId: `${snapshot.projectId}:${risk.riskId}:${risk.level}:${forecast.predictedFinish}`,
          level: risk.level,
          title: risk.title,
          message: risk.detail,
          recipientIds: [...new Set([...risk.ownerIds, snapshot.managerId])],
          taskId: risk.taskId,
          sources: risk.sources,
        }],
  );
}
