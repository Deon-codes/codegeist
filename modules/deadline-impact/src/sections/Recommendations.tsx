import { useMemo } from 'react';
import { Card, Empty, Sources } from '../components/ui';
import { formatDate, workingDays } from '../engine/format';
import { buildRecoveryPlan, recommend } from '../engine/recommendations';
import { isEmptyScenario, simulate } from '../engine/simulator';
import { useWorkspace } from '../services/workspace';
import type { Scenario } from '../types/forecast';

export function Recommendations({ onTry }: { onTry(): void }) {
  const { current: { snapshot, forecast }, setScenario } = useWorkspace();
  const plan = useMemo(() => buildRecoveryPlan(snapshot, forecast), [snapshot, forecast]);
  const single = useMemo(() => recommend(snapshot, forecast), [snapshot, forecast]);
  const planned = useMemo(() => simulate(snapshot, plan.scenario, forecast).after, [snapshot, plan, forecast]);
  const tryIt = (scenario: Scenario) => { setScenario(scenario); onTry(); };

  return (
    <>
      <Card
        title="Recovery plan"
        hint={forecast.delayDays ? (plan.remainingDelayDays ? `Reduces the delay from ${workingDays(forecast.delayDays)} to ${plan.remainingDelayDays}` : `Meets the deadline, finishing ${formatDate(planned.predictedFinish)}`) : undefined}
        action={!isEmptyScenario(plan.scenario) && <button className="btn btn-primary" onClick={() => tryIt(plan.scenario)}>Open plan in simulator</button>}
      >
        {plan.steps.length ? (
          <ol className="grid gap-3">
            {plan.steps.map((s, i) => (
              <li key={s.recommendationId} className="flex gap-3 rounded-xl bg-sunken p-3.5">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-text">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{s.title}</p>
                  <p className="mt-0.5 mb-1.5 text-[13px] text-muted">{s.rationale}</p>
                  <Sources sources={s.sources} />
                </div>
                {s.kind !== 'renegotiate' && <span className="text-[13px] font-medium whitespace-nowrap">{s.recoveredDays ? `Saves ${s.recoveredDays}d` : 'Helps later steps'}</span>}
              </li>
            ))}
          </ol>
        ) : <Empty title={forecast.status === 'ok' ? 'No recovery needed' : 'No plan yet'}>{forecast.riskReason}</Empty>}
      </Card>

      {single.length > 0 && (
        <Card fold="closed" title={`Single changes (${single.length})`} hint="Days saved by each change on its own. Savings do not simply add up.">
          <ul className="grid gap-2 lg:grid-cols-2">
            {single.map((r) => (
              <li key={r.recommendationId} className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
                <div className="min-w-0"><p className="font-medium">{r.title}</p><p className="text-[13px] text-muted">Saves {workingDays(r.recoveredDays)}</p></div>
                <button className="btn" onClick={() => tryIt(r.scenario)} aria-label={`Try: ${r.title}`}>Try</button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
