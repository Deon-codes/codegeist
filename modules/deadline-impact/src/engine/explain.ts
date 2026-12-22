import type { ProjectForecast } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import { formatDate, workingDays } from './format';

/** Plain-language brief built only from calculated figures. No AI service is called. */
export function explainForecast(snapshot: ProjectSnapshot, forecast: ProjectForecast): string {
  if (forecast.status === 'insufficient_data' || !forecast.predictedFinish) {
    return `${snapshot.name} has no reliable forecast yet. ${forecast.riskReason}`;
  }
  const open = forecast.tasks.filter((t) => t.task.status !== 'done');
  if (open.length === 0) return `${snapshot.name} is complete. The last task finished on ${formatDate(forecast.predictedFinish)}.`;
  const need = `The remaining work needs ${workingDays(forecast.durationDays!)}, and ${forecast.availableDays} ${forecast.availableDays === 1 ? 'is' : 'are'} left before ${formatDate(forecast.approvedDeadline)}.`;
  const result = forecast.delayDays
    ? `Delivery is forecast for ${formatDate(forecast.predictedFinish)}, ${workingDays(forecast.delayDays)} late.`
    : `Delivery is forecast for ${formatDate(forecast.predictedFinish)}, on time.`;
  const cause = forecast.delayDays ? forecast.rootCauses[0]?.summary : undefined;
  return [need, result, cause].filter(Boolean).join(' ');
}
