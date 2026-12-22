import { useMemo } from 'react';
import { Bar, BarChart, Cell, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Empty, oneDecimal, RiskBadge } from '../components/ui';
import { formatDate, workingDays } from '../engine/format';
import { buildRecoveryPlan } from '../engine/recommendations';
import { emptyScenario, isEmptyScenario, simulate } from '../engine/simulator';
import { useWorkspace } from '../services/workspace';
import type { Scenario } from '../types/forecast';

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
const without = <T,>(record: Record<string, T>, id: string) => Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

export function RecoverySimulator() {
  const { current: { snapshot, forecast }, scenario, setScenario, savedPlans, savePlan } = useWorkspace();
  const result = useMemo(() => simulate(snapshot, scenario, forecast), [snapshot, scenario, forecast]);
  const plan = useMemo(() => buildRecoveryPlan(snapshot, forecast), [snapshot, forecast]);
  const { after } = result;

  if (!forecast.predictedFinish || forecast.delayDays === null) return <Card><Empty title="Nothing to simulate yet">{forecast.riskReason}</Empty></Card>;
  const open = forecast.tasks.filter((t) => t.task.status !== 'done');
  if (!open.length) return <Card><Empty title="All work is finished">There is nothing left to reschedule.</Empty></Card>;

  const update = (change: Partial<Scenario>) => setScenario({ ...scenario, ...change });
  const unchanged = isEmptyScenario(scenario);
  const openIds = new Set(open.map((t) => t.task.taskId));
  const links = forecast.dependencies.filter((d) => openIds.has(d.from) && openIds.has(d.to));
  const blockers = snapshot.blockers.filter((b) => !b.resolved && openIds.has(b.taskId));
  const keyOf = (id: string) => snapshot.tasks.find((t) => t.taskId === id)!.key;
  const recovered = result.recoveredDays ?? 0;
  const chart = [{ name: 'Current', days: forecast.durationDays! }, { name: 'Simulated', days: after.durationDays! }];
  const options = [{ name: 'Current forecast', scenario: emptyScenario() }, ...savedPlans].map((s) => ({ ...s, after: simulate(snapshot, s.scenario, forecast).after }));

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div aria-live="polite">
            <p className="text-[13px] text-muted">Simulated finish</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">{formatDate(after.predictedFinish)} <RiskBadge level={after.riskLevel} /></p>
            <p className="mt-1 text-[13px]">
              {unchanged ? 'No changes yet. ' : recovered > 0 ? `Recovers ${workingDays(recovered)}. ` : recovered < 0 ? `Adds ${workingDays(-recovered)}. ` : 'Finish date does not change. '}
              {after.delayDays ? `Still ${workingDays(after.delayDays)} late.` : 'Meets the approved deadline.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {forecast.delayDays > 0 && !isEmptyScenario(plan.scenario) && <button className="btn btn-primary" onClick={() => setScenario(plan.scenario)}>Load suggested plan</button>}
            <button className="btn" disabled={unchanged} onClick={savePlan}>Save to compare</button>
            <button className="btn" disabled={unchanged} onClick={() => setScenario(emptyScenario())}>Reset</button>
          </div>
        </div>
        <div className="mt-4 h-36">
          <ResponsiveContainer>
            <BarChart data={chart} layout="vertical" barSize={22} margin={{ top: 22, right: 48, left: 0, bottom: 0 }}>
              <XAxis type="number" domain={[0, (max: number) => Math.max(max, forecast.availableDays!) + 1]} hide />
              <YAxis type="category" dataKey="name" width={76} axisLine={false} tickLine={false} tick={{ fontSize: 13, fill: 'var(--color-ink)' }} />
              <Tooltip contentStyle={{ background: 'var(--color-card)', border: '1px solid var(--color-line)', borderRadius: 12, color: 'var(--color-ink)' }} itemStyle={{ color: 'var(--color-ink)' }} cursor={{ fill: 'var(--color-hover)' }} formatter={(value) => [workingDays(Number(value)), 'Work left']} />
              <Bar dataKey="days" radius={[0, 4, 4, 0]} isAnimationActive={false}>
                <Cell fill="var(--color-idle)" /><Cell fill="var(--color-brand)" />
                <LabelList dataKey="days" position="right" formatter={(v) => `${v} days`} fill="var(--color-ink)" fontSize={13} />
              </Bar>
              <ReferenceLine x={forecast.availableDays!} stroke="var(--color-bad)" strokeWidth={2} strokeDasharray="5 4" label={{ value: `${workingDays(forecast.availableDays!)} available`, position: 'top', fill: 'var(--color-bad-text)', fontSize: 12 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-[13px] text-muted">This is a simulation. Nothing changes in Jira.</p>
        {result.rejected.map((r) => <p key={r} role="alert" className="mt-2 text-[13px] text-bad-text">{r}</p>)}
      </Card>

      <Card fold="open" title="Remaining effort and people" hint="Change the hours left, add a helper, or move work to someone else">
        <div className="overflow-x-auto">
          <table className="table [&_td]:align-middle">
            <thead><tr><th>Task</th><th>Hours left</th><th>Owner</th><th>Helper</th><th>Do first</th><th>Simulated finish</th></tr></thead>
            <tbody>
              {open.map(({ task, remainingHours, isCritical }) => {
                const id = task.taskId;
                const hours = scenario.remainingHours[id] ?? remainingHours;
                const max = Math.max(40, Math.ceil((task.estimateHours ?? 0) / 4) * 4, Math.ceil(remainingHours / 4) * 4);
                const team = snapshot.people.filter((p) => p.team === task.team);
                const owner = scenario.reassignTo[id] ?? task.assigneeIds[0] ?? '';
                return (
                  <tr key={id}>
                    <td className="min-w-52">{task.key} {task.title}{isCritical && <span className="ml-2 text-xs font-medium whitespace-nowrap text-brand-text">Critical</span>}</td>
                    <td>
                      <span className="flex items-center gap-2">
                        <input aria-label={`Hours left on ${task.key}`} type="range" min={0} max={max} step={1} value={hours} className="w-32"
                          onChange={(e) => update({ remainingHours: Number(e.target.value) === remainingHours ? without(scenario.remainingHours, id) : { ...scenario.remainingHours, [id]: Number(e.target.value) } })} />
                        <span className="w-10 tabular-nums">{oneDecimal(hours)}h</span>
                      </span>
                    </td>
                    <td>
                      <select aria-label={`Owner of ${task.key}`} className="field" value={owner}
                        onChange={(e) => update({ reassignTo: e.target.value === (task.assigneeIds[0] ?? '') ? without(scenario.reassignTo, id) : { ...scenario.reassignTo, [id]: e.target.value }, helpers: without(scenario.helpers, id) })}>
                        {!task.assigneeIds.length && <option value="">Unassigned</option>}
                        {team.map((p) => <option key={p.personId} value={p.personId}>{p.name}</option>)}
                      </select>
                    </td>
                    <td>
                      <select aria-label={`Helper on ${task.key}`} className="field" value={scenario.helpers[id]?.[0] ?? ''}
                        onChange={(e) => update({ helpers: e.target.value ? { ...scenario.helpers, [id]: [e.target.value] } : without(scenario.helpers, id) })}>
                        <option value="">None</option>
                        {team.filter((p) => p.personId !== owner).map((p) => <option key={p.personId} value={p.personId}>{p.name}</option>)}
                      </select>
                    </td>
                    <td><input aria-label={`Do ${task.key} first`} type="checkbox" checked={scenario.prioritisedTaskIds.includes(id)} onChange={() => update({ prioritisedTaskIds: toggle(scenario.prioritisedTaskIds, id) })} /></td>
                    <td className="whitespace-nowrap">{formatDate(after.tasks.find((t) => t.task.taskId === id)!.forecastFinish)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card fold="closed" title="Run tasks in parallel" hint="Only a preferred order can be overlapped">
          {links.length ? (
            <ul className="grid gap-3">
              {links.map((d) => (
                <li key={d.dependencyId}>
                  <label className={`flex gap-2.5 ${d.type === 'hard' ? 'text-muted' : ''}`}>
                    <input type="checkbox" className="mt-1" disabled={d.type === 'hard'} checked={scenario.overlapDependencyIds.includes(d.dependencyId)}
                      onChange={() => update({ overlapDependencyIds: toggle(scenario.overlapDependencyIds, d.dependencyId) })} />
                    <span>{keyOf(d.from)} and {keyOf(d.to)}<span className="block text-[13px] text-muted">{d.type === 'hard' ? 'Cannot overlap. ' : ''}{d.reason}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <Empty title="No links between open tasks" />}
        </Card>
        <Card fold="closed" title={`Clear blockers (${blockers.length})`} hint="See what happens if a blocker is resolved today">
          {blockers.length ? (
            <ul className="grid gap-3">
              {blockers.map((b) => (
                <li key={b.blockerId}>
                  <label className="flex gap-2.5">
                    <input type="checkbox" className="mt-1" checked={scenario.resolvedBlockerIds.includes(b.blockerId)} onChange={() => update({ resolvedBlockerIds: toggle(scenario.resolvedBlockerIds, b.blockerId) })} />
                    <span>{keyOf(b.taskId)}: {b.description}
                      <span className="block text-[13px] text-muted">{b.expectedResolution ? `Expected to clear on ${formatDate(b.expectedResolution)}` : 'No resolution date, so the forecast already assumes work can start'}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <Empty title="No open blockers" />}
        </Card>
      </div>

      {savedPlans.length > 0 && (
        <Card title="Compare plans">
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Plan</th><th>Finish</th><th>Work left</th><th>Delay</th><th>Risk</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {options.map((o, i) => (
                  <tr key={o.name}>
                    <td className="font-medium">{o.name}</td>
                    <td className="whitespace-nowrap">{formatDate(o.after.predictedFinish)}</td>
                    <td className="whitespace-nowrap">{workingDays(o.after.durationDays!)}</td>
                    <td className="whitespace-nowrap">{o.after.delayDays ? `+${workingDays(o.after.delayDays)}` : 'On time'}</td>
                    <td><RiskBadge level={o.after.riskLevel} /></td>
                    <td>{i > 0 && <button className="btn" onClick={() => setScenario(o.scenario)}>Load</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
