import { useMemo } from 'react';
import { Card, RiskBadge, Sources, Stat } from '../components/ui';
import { explainForecast } from '../engine/explain';
import { formatDate, plural, workingDays } from '../engine/format';
import { buildRecoveryPlan } from '../engine/recommendations';
import { useWorkspace } from '../services/workspace';

export function DeadlineOverview({ onShowPlan }: { onShowPlan(): void }) {
  const { entries, current: { snapshot, forecast }, selectProject } = useWorkspace();
  const { delayDays } = forecast;
  const step = useMemo(() => buildRecoveryPlan(snapshot, forecast).steps[0], [snapshot, forecast]);
  const lateMilestones = forecast.milestones.filter((m) => m.delayDays).length;
  const difference = (days: number | null) => (days === null ? 'No forecast' : days ? `${workingDays(days)} late` : 'On time');
  return (
    <>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat
          icon="calendar" label="Committed delivery" value={formatDate(forecast.approvedDeadline)}
          note={forecast.baselineDeadline !== forecast.approvedDeadline ? `Originally ${formatDate(forecast.baselineDeadline)}` : 'Approved deadline'}
        />
        <Stat icon="clock" label="Predicted delivery" value={forecast.predictedFinish ? formatDate(forecast.predictedFinish) : 'No forecast'} note="If work continues as it is now" />
        <Stat icon="warning" label="Difference" value={delayDays === null ? 'Unknown' : delayDays ? `+${plural(delayDays, 'day')}` : 'On time'} note="Working days" />
        <Stat icon="target" label="Late milestones" value={`${lateMilestones} of ${forecast.milestones.length}`} note={snapshot.name} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
        <Card title={delayDays ? 'Why it is late, and what to do' : 'Where things stand'} action={<RiskBadge level={forecast.riskLevel} />}>
          <p className="max-w-prose leading-relaxed">{delayDays && forecast.rootCauses[0] ? forecast.rootCauses[0].summary : forecast.riskReason}</p>
          {step && <p className="mt-3 max-w-prose leading-relaxed"><span className="font-medium">Next step:</span> {step.title}</p>}
          {step && <button className="btn btn-primary mt-4" onClick={onShowPlan}>See recovery plan</button>}
          <details className="mt-4 text-[13px]">
            <summary className="cursor-pointer text-muted hover:text-ink">Full explanation and evidence</summary>
            <p className="mt-2 mb-2 max-w-prose leading-relaxed">{explainForecast(snapshot, forecast)}</p>
            {forecast.rootCauses[0] && <Sources sources={forecast.rootCauses[0].sources} />}
          </details>
        </Card>
        <Card title="Milestones">
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Milestone</th><th>Committed</th><th>Predicted</th><th>Difference</th></tr></thead>
              <tbody>
                {forecast.milestones.map((m) => (
                  <tr key={m.milestoneId}>
                    <td className="font-medium">{m.name}</td>
                    <td className="whitespace-nowrap">{formatDate(m.committedDate)}</td>
                    <td className="whitespace-nowrap">{m.forecastDate ? formatDate(m.forecastDate) : '–'}</td>
                    <td className={m.delayDays ? 'font-medium text-[#b91c1c]' : 'text-muted'}>{difference(m.delayDays)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <Card fold="closed" title={`All projects (${entries.length})`} hint="Choose a project to see its details in every section">
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Project</th><th>Risk</th><th>Committed</th><th>Predicted</th><th>Difference</th><th>Why</th></tr></thead>
            <tbody>
              {entries.map(({ snapshot: s, forecast: f }) => (
                <tr key={s.projectId} className={s === snapshot ? 'bg-[#f5f8fe]' : ''}>
                  <td className="min-w-44 pl-2">
                    <button className="link text-left font-medium" aria-pressed={s === snapshot} onClick={() => selectProject(s.projectId)}>{s.name}</button>
                    <div className="text-muted">{s.client}</div>
                  </td>
                  <td><RiskBadge level={f.riskLevel} /></td>
                  <td className="whitespace-nowrap">{formatDate(f.approvedDeadline)}</td>
                  <td className="whitespace-nowrap">{f.predictedFinish ? formatDate(f.predictedFinish) : '–'}</td>
                  <td className="whitespace-nowrap">{difference(f.delayDays)}</td>
                  <td className="min-w-64 text-muted">{f.rootCauses.length && f.delayDays ? f.rootCauses[0]!.summary : f.riskReason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
