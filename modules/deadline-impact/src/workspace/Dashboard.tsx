import { Icon, type IconName } from '../components/icons';
import { Card, Empty, PageHeader, personName, Progress, RISK, RiskBadge, Stat, Status, type Tone } from '../components/ui';
import { formatDate, formatDay, plural, workingDays } from '../engine/format';
import { buildRecoveryPlan } from '../engine/recommendations';
import { useWorkspace, type Entry } from '../services/workspace';
import type { TaskForecast } from '../types/forecast';
import type { ActionAlert } from './alerts';
import { useLead } from './lead';
import { linkTo } from './navigation';

/** Completion weighted by estimate. Tasks without an estimate count as one day. */
export function completion(tasks: TaskForecast[]): number {
  const weight = (t: TaskForecast) => t.task.estimateHours || 8;
  const total = tasks.reduce((sum, t) => sum + weight(t), 0);
  return total ? tasks.reduce((sum, t) => sum + weight(t) * t.progressPercent, 0) / total : 0;
}
export const isOpen = (t: TaskForecast) => t.task.status !== 'done';
const isLate = (t: TaskForecast) => isOpen(t) && (t.varianceDays ?? 0) > 0;

export function Dashboard({ lead, alerts }: { lead: string; alerts: ActionAlert[] }) {
  const { entries, current } = useWorkspace();
  const tasks = entries.flatMap((e) => e.forecast.tasks);
  const milestones = entries.flatMap((e) => e.forecast.milestones);
  const late = milestones.filter((m) => m.delayDays).length;
  const onTime = milestones.filter((m) => m.delayDays === 0).length;
  const lateProjects = entries.filter((e) => e.forecast.delayDays).length;
  const hour = new Date().getHours();
  const progress = completion(tasks);

  return (
    <main className="mx-auto max-w-[1440px] px-6 pb-10">
      <PageHeader
        title={<>Good {hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, {lead.split(' ')[0]} <span aria-hidden="true">👋</span></>}
        subtitle="Here’s what is happening across your projects."
      >
        <p className="btn pointer-events-none"><Icon name="calendar" className="size-4" />As of {formatDate(current.snapshot.asOf)}{current.snapshot.isDemo && ' · Demo data'}</p>
      </PageHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon="people" label="Team Commitments" value={tasks.filter((t) => isOpen(t) && t.task.assigneeIds.length).length} note={`Open assigned tasks in ${plural(entries.length, 'project')}`} />
          <Stat icon="target" label="Execution Progress" value={<span className="flex items-center gap-3">{Math.round(progress)}%<Progress percent={progress} label="Execution progress" on="brand" /></span>} look="brand" note="Share of estimated work done" />
          <Stat icon="warning" look="inverse" label="At-Risk Deliverables" value={late} note={`of ${plural(milestones.length, 'milestone')} forecast late`} />
          <Stat icon="pulse" label="Delivery Health" value={<Health lateProjects={lateProjects} />} note={`${onTime} of ${plural(milestones.length, 'milestone')} on schedule`} />
        </div>
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <ProjectOverview />
          <Brief entry={current} />
        </div>
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <TeamSnapshot entry={current} />
          <MeetingCommitments />
          <ActionAlerts alerts={alerts} />
        </div>
      </div>
    </main>
  );
}

const Health = ({ lateProjects }: { lateProjects: number }) => (
  <span className="font-medium tracking-normal [&>span]:text-xl"><Status tone={lateProjects ? 'bad' : 'good'}>{lateProjects ? `${plural(lateProjects, 'project')} late` : 'On track'}</Status></span>
);

function ProjectOverview() {
  const { driftReports } = useLead();
  const { entries, current, selectProject } = useWorkspace();
  const alignment = (projectId: string) => {
    const findings = driftReports[projectId]?.[0]?.report.findings;
    if (!findings) return null;
    return { met: findings.filter((f) => f.verdict === 'Met').length, total: findings.length };
  };
  return (
    <Card icon="folder" title="Project Delivery Overview" hint="Choose a project to see its brief and team">
      <div className="-my-2 overflow-x-auto">
        <table className="table [&_td]:pr-3 [&_td]:align-middle [&_th]:pr-3">
          <thead><tr><th className="pl-2">Project</th><th>Progress</th><th>Deadline</th><th>Risk</th><th>Alignment</th></tr></thead>
          <tbody>
            {entries.map((e) => {
              const { snapshot: s, forecast: f } = e;
              const percent = completion(f.tasks);
              const aligned = alignment(s.projectId);
              return (
                <tr key={s.projectId} className={e === current ? 'bg-brand-soft' : ''}>
                  <td className="min-w-44 pl-2">
                    <button className="text-left font-medium hover:underline" aria-pressed={e === current} onClick={() => selectProject(s.projectId)}>{s.name}<span className="block font-normal text-muted">{s.client}</span></button>
                  </td>
                  <td className="min-w-28"><span className="flex items-center gap-2.5 tabular-nums"><span className="w-8 font-medium">{Math.round(percent)}%</span><Progress percent={percent} label={`${s.name} progress`} /></span></td>
                  <td className="whitespace-nowrap">{f.approvedDeadline ? formatDay(f.approvedDeadline) : '–'}<span className="block text-muted">{f.predictedFinish ? `Forecast ${formatDay(f.predictedFinish)}` : 'No forecast'}</span></td>
                  <td><RiskBadge level={f.riskLevel} /></td>
                  <td className="whitespace-nowrap">{aligned ? <a className="link" href={linkTo('drift')}>{aligned.met} of {aligned.total} met</a> : <span className="text-muted">No data</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Brief({ entry: { snapshot, forecast } }: { entry: Entry }) {
  const cause = forecast.delayDays ? forecast.rootCauses[0] : undefined;
  const causeTask = forecast.tasks.find((t) => t.task.taskId === cause?.taskId);
  const step = buildRecoveryPlan(snapshot, forecast).steps[0];
  const keys = cause?.downstreamTaskIds.map((id) => forecast.tasks.find((t) => t.task.taskId === id)!.task.key) ?? [];
  const points: { icon: IconName; text: string }[] = [
    { icon: 'check', text: forecast.delayDays ? `Delivery is likely to slip by ${workingDays(forecast.delayDays)}` : forecast.riskReason },
    ...(causeTask ? [{ icon: 'people' as const, text: `${keys.length ? `${keys.join(', ')} ${keys.length > 1 ? 'wait' : 'waits'} for ` : 'The delay starts at '}${causeTask.task.key} ${causeTask.task.title} (${Math.round(causeTask.progressPercent)}% done)` }] : []),
    ...(step ? [{ icon: 'link' as const, text: step.title }] : []),
  ];
  return (
    <Card icon="brief" title="Delivery Intelligence Brief" hint={snapshot.name}>
      <div className="grid items-center gap-6 sm:grid-cols-[minmax(0,1fr)_210px]">
        <div>
          <ul className="grid gap-4">
            {points.map((p) => <li key={p.icon} className="flex gap-2.5"><Icon name={p.icon} className="mt-0.5 size-[18px] text-muted" /><span>{p.text}</span></li>)}
          </ul>
          <a className="group mt-6 inline-flex" href={linkTo('deadline')}><span className="btn px-4 py-2 group-hover:bg-hover">View insights</span><span aria-hidden="true" className="btn size-9 justify-center p-0 group-hover:bg-hover"><Icon name="chevron" className="size-4" /></span></a>
        </div>
        <Gauge entry={{ snapshot, forecast }} />
      </div>
    </Card>
  );
}

function Gauge({ entry: { forecast } }: { entry: Entry }) {
  if (!forecast.predictedFinish) return <Empty title="No forecast yet" />;
  const critical = forecast.tasks.filter((t) => isLate(t) && t.isCritical).length;
  const late = forecast.tasks.filter(isLate).length - critical;
  const parts = [
    { label: 'On time', count: forecast.tasks.length - late - critical, color: 'var(--color-brand)' },
    { label: 'Late', count: late, color: 'var(--color-warn)' },
    { label: 'Critical', count: critical, color: 'var(--color-bad)' },
  ];
  const shown = parts.filter((p) => p.count);
  const gap = 2;
  const room = 100 - gap * (shown.length - 1);
  let start = 0;
  return (
    <div className="border-line text-center sm:border-l sm:pl-6">
      <div className="relative">
        <svg aria-hidden="true" viewBox="0 0 200 108" className="w-full">
          {shown.map((p) => {
            const length = (p.count / forecast.tasks.length) * room;
            const arc = <path key={p.label} d="M14 100a86 86 0 01172 0" pathLength={100} fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${length} 200`} strokeDashoffset={-start} />;
            start += length + gap;
            return arc;
          })}
        </svg>
        <p className="absolute inset-x-0 bottom-0 figure text-[28px]">{formatDay(forecast.predictedFinish)}</p>
      </div>
      <p className="mt-1 text-[13px] text-muted">Predicted delivery</p>
      <dl className="mt-3 grid grid-cols-3">
        {parts.map((p) => <div key={p.label} className="flex flex-col-reverse"><dt className="flex items-center justify-center gap-1.5 text-xs text-muted"><span aria-hidden="true" className="size-2 rounded-full" style={{ background: p.color }} />{p.label}</dt><dd className="text-lg font-semibold">{p.count}</dd></div>)}
      </dl>
      <p className="mt-1 text-xs text-muted">Tasks</p>
    </div>
  );
}

function TeamSnapshot({ entry: { snapshot, forecast } }: { entry: Entry }) {
  const team = snapshot.people.flatMap((person) => {
    const tasks = forecast.tasks.filter((t) => t.task.assigneeIds.includes(person.personId));
    if (!tasks.length) return [];
    const open = tasks.filter(isOpen);
    const status: [Tone, string] = !open.length ? ['good', 'Done']
      : snapshot.blockers.some((b) => !b.resolved && open.some((t) => t.task.taskId === b.taskId)) ? ['bad', 'Blocked']
      : open.some((t) => t.ownSlipDays > 0) ? ['warning', 'Behind plan']
      : open.some(isLate) ? ['neutral', 'Waiting on others']
      : forecast.status === 'insufficient_data' ? ['neutral', 'No forecast']
      : ['good', 'On track'];
    return [{ person, percent: completion(tasks), done: tasks.length - open.length, total: tasks.length, status }];
  });
  return (
    <Card icon="people" title="Team Snapshot" hint={snapshot.name}>
      {team.length ? (
        <ul className="-my-2.5 divide-y divide-line">
          {team.map(({ person, percent, done, total, status: [tone, label] }) => (
            <li key={person.personId} className="grid grid-cols-[28px_minmax(0,1fr)_64px_124px] items-center gap-3 py-2 text-[13px]">
              <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-track text-xs font-semibold text-muted">{person.name[0]}</span>
              <span className="font-medium">{person.name}<span className="block font-normal text-muted">{done} of {plural(total, 'task')} done</span></span>
              <span><Progress percent={percent} label={`${person.name}'s tasks`} /></span>
              <span><Status tone={tone}>{label}</Status></span>
            </li>
          ))}
        </ul>
      ) : <Empty title="Nobody is assigned yet" />}
    </Card>
  );
}

function MeetingCommitments() {
  const { entries } = useWorkspace();
  const commitments = entries
    .flatMap(({ snapshot }) => snapshot.commitments.filter((c) => c.confirmationStatus !== 'rejected').map((c) => ({ ...c, snapshot })))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);
  return (
    <Card icon="message" title="Recent Meeting Commitments">
      {commitments.length ? (
        <ul className="-my-2.5 divide-y divide-line">
          {commitments.map((c) => (
            <li key={c.commitmentId} className="flex items-start justify-between gap-3 py-2.5 text-[13px]">
              <span><span className="font-medium">{c.title}</span><span className="block text-muted">{c.assigneeId ? personName(c.snapshot, c.assigneeId) : 'No owner'}{c.dueDate && `, due ${formatDay(c.dueDate)}`} · {c.sourceReference}</span></span>
              <Status tone={c.confirmationStatus === 'confirmed' ? 'good' : 'warning'}>{c.confirmationStatus === 'confirmed' ? 'Confirmed' : 'To confirm'}</Status>
            </li>
          ))}
        </ul>
      ) : <Empty title="No commitments from meetings" />}
    </Card>
  );
}

function ActionAlerts({ alerts }: { alerts: ActionAlert[] }) {
  const { selectProject } = useWorkspace();
  const dot: Record<Tone, string> = { critical: 'bg-critical', bad: 'bg-bad', warning: 'bg-warn', good: '', neutral: '' };
  return (
    <Card id="action-alerts" icon="bell" title={`Action Alerts (${alerts.length})`}>
      {alerts.length ? (
        <ul className="-my-2.5 divide-y divide-line">
          {alerts.map((a) => (
            <li key={a.id}>
              <a href={a.href} title={a.detail} onClick={() => selectProject(a.projectId)} className="flex gap-2.5 py-2.5 text-[13px] hover:underline">
                <span aria-hidden="true" className={`mt-1.5 size-[7px] shrink-0 rounded-full ${dot[a.tone]}`} />{a.title}
              </a>
            </li>
          ))}
        </ul>
      ) : <Empty title="Nothing needs your attention" />}
    </Card>
  );
}
