import { Card, Empty, namesOf, oneDecimal } from '../components/ui';
import { formatDate, workingDays } from '../engine/format';
import { useWorkspace } from '../services/workspace';

export function CriticalPath() {
  const { snapshot, forecast } = useWorkspace().current;
  const path = forecast.criticalPath.map((id) => forecast.tasks.find((t) => t.task.taskId === id)!);
  if (!path.length) return <Card><Empty title="No critical path">{forecast.riskReason}</Empty></Card>;
  return (
    <Card title={path.map((t) => t.task.key).join(' → ')} hint="These tasks have no slack. If one slips, delivery slips.">
      <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Order</th><th>Task</th><th>Owner</th><th>Work left</th><th>Predicted finish</th><th>Against plan</th><th>Waits for</th></tr></thead>
          <tbody>
            {path.map((t, i) => (
              <tr key={t.task.taskId}>
                <td>{i + 1}</td>
                <td className="min-w-52 font-medium">{t.task.key} {t.task.title}</td>
                <td className="whitespace-nowrap">{namesOf(snapshot, t.task.assigneeIds)}</td>
                <td className="whitespace-nowrap">{oneDecimal(t.remainingHours)} h</td>
                <td className="whitespace-nowrap">{formatDate(t.forecastFinish)}</td>
                <td className="whitespace-nowrap">{t.varianceDays === null ? '–' : t.varianceDays === 0 ? 'On plan' : `${workingDays(Math.abs(t.varianceDays))} ${t.varianceDays > 0 ? 'late' : 'early'}`}</td>
                <td className="min-w-40 text-muted">
                  {i === 0 ? 'Nothing' : t.waitsFor?.kind === 'person' ? `${namesOf(snapshot, t.task.assigneeIds)} to finish ${path[i - 1]!.task.key}` : path[i - 1]!.task.key}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
