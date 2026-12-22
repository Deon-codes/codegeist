import { useState } from 'react';
import { Icon } from '../components/icons';
import { Card, Empty, namesOf, personName } from '../components/ui';
import { mondayOf, packRows, weeksOfMonth, workSpan, type Span } from '../engine/board';
import { addCalendarDays, calendarDaysBetween, isWorkingDay } from '../engine/calendar';
import { formatDate, formatDay, workingDays } from '../engine/format';
import { useWorkspace } from '../services/workspace';
import type { TaskForecast } from '../types/forecast';
import type { ProjectSnapshot } from '../types/project';
import type { IsoDate } from '../types/shared';

const LOOKS = {
  critical: { label: 'Sets the finish date', color: 'var(--color-work-critical)', ink: 'var(--color-on-work-critical)' },
  blocked: { label: 'Blocked', color: 'var(--color-work-blocked)', ink: 'var(--color-on-work-blocked)' },
  other: { label: 'Other work', color: 'var(--color-work-other)', ink: 'var(--color-on-work-other)' },
  done: { label: 'Finished', color: 'var(--color-work-done)', ink: 'var(--color-on-work-done)' },
};
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const asDate = (date: IsoDate) => new Date(`${date}T00:00:00Z`);
const range = ({ from, to }: Span) => (from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`);
const initials = (name: string) => name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase();
const difference = (days: number | null) =>
  days === null ? null : days === 0 ? 'On plan' : `${workingDays(Math.abs(days))} ${days > 0 ? 'late' : 'early'}`;

const isBlocked = (snapshot: ProjectSnapshot, t: TaskForecast) => snapshot.blockers.some((b) => !b.resolved && b.taskId === t.task.taskId);
const lookOf = (snapshot: ProjectSnapshot, t: TaskForecast): keyof typeof LOOKS =>
  t.task.status === 'done' ? 'done' : isBlocked(snapshot, t) ? 'blocked' : t.isCritical ? 'critical' : 'other';
const stateOf = (snapshot: ProjectSnapshot, t: TaskForecast) =>
  t.task.status === 'done' ? 'Finished' : isBlocked(snapshot, t) ? (t.isCritical ? 'Blocked, sets the finish date' : 'Blocked')
    : t.isCritical ? 'Sets the finish date' : t.task.status === 'in_progress' ? 'In progress' : 'Not started';

export function InteractiveTimeline() {
  const { snapshot, forecast } = useWorkspace().current;
  const [showDone, setShowDone] = useState(false);
  const [showPlan, setShowPlan] = useState(true);
  const [view, setView] = useState<'week' | 'month'>('week');
  const [anchor, setAnchor] = useState<IsoDate>(snapshot.asOf);
  const [selected, setSelected] = useState<string | null>(null);

  const rows = forecast.tasks
    .filter((t) => showDone || t.task.status !== 'done')
    .sort((a, b) => (a.forecastStart ?? '9').localeCompare(b.forecastStart ?? '9') || (a.forecastFinish ?? '9').localeCompare(b.forecastFinish ?? '9'));

  if (!forecast.predictedFinish || !rows.length) {
    return (
      <Card>
        <Empty title={rows.length ? 'No timeline yet' : 'All work is finished'}>
          <p>{rows.length ? forecast.riskReason : 'Show finished work to see how it went.'}</p>
          {!rows.length && <button className="btn mt-3" onClick={() => setShowDone(true)}>Show finished work</button>}
        </Empty>
      </Card>
    );
  }

  const dates = [
    snapshot.asOf, forecast.approvedDeadline, forecast.predictedFinish, forecast.proposedDeadline,
    ...rows.flatMap((t) => [workSpan(t)?.from, workSpan(t)?.to, t.task.plannedStart, t.task.plannedFinish]),
    ...forecast.milestones.map((m) => m.committedDate),
  ].filter((d): d is IsoDate => !!d).sort();
  const weeks = view === 'week' ? [mondayOf(anchor)] : weeksOfMonth(anchor);
  const lastDay = addCalendarDays(weeks.at(-1)!, 6);
  const move = (by: 1 | -1) => {
    if (view === 'week') return setAnchor(addCalendarDays(weeks[0]!, by * 7));
    const first = `${anchor.slice(0, 7)}-01`;
    setAnchor(`${addCalendarDays(first, by === 1 ? 32 : -1).slice(0, 7)}-01`);
  };
  const detail = rows.find((t) => t.task.taskId === selected);

  return (
    <>
      <Card
        title="Planned, actual and forecast"
        hint={forecast.delayDays ? `Forecast finish is ${workingDays(forecast.delayDays)} after the approved deadline` : 'Forecast finish is within the approved deadline'}
        action={
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            <label className="flex items-center gap-2"><input type="checkbox" checked={showPlan} onChange={(e) => setShowPlan(e.target.checked)} />Show original plan</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />Show finished work</label>
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button className="btn rounded-full px-2" aria-label={`Previous ${view}`} disabled={weeks[0]! <= dates[0]!} onClick={() => move(-1)}><Icon name="chevron" className="size-4 rotate-180" /></button>
            <p className="min-w-36 rounded-full bg-inverse px-4 py-1.5 text-center text-[13px] font-medium text-on-inverse" aria-live="polite">
              {view === 'week' ? range({ from: weeks[0]!, to: lastDay }) : monthName.format(asDate(anchor))}
            </p>
            <button className="btn rounded-full px-2" aria-label={`Next ${view}`} disabled={lastDay >= dates.at(-1)!} onClick={() => move(1)}><Icon name="chevron" className="size-4" /></button>
          </div>
          <div className="flex gap-1.5">
            <button className="btn rounded-full" onClick={() => setAnchor(snapshot.asOf)}>Today</button>
            {(['week', 'month'] as const).map((v) => (
              <button key={v} aria-pressed={view === v} className={`btn rounded-full ${view === v ? 'btn-primary' : ''}`} onClick={() => setView(v)}>{v === 'week' ? 'Week' : 'Month'}</button>
            ))}
          </div>
        </div>

        <div className="mt-4 overflow-x-auto pb-1">
          <div className="grid min-w-[900px] gap-4">
            {weeks.map((monday) => (
              <Week key={monday} monday={monday} rows={rows} compact={view === 'month'} month={view === 'month' ? anchor.slice(0, 7) : null} showPlan={showPlan} selected={selected} onSelect={(id) => setSelected(id === selected ? null : id)} />
            ))}
          </div>
        </div>

        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
          {Object.entries(LOOKS).filter(([key]) => key !== 'done' || showDone).map(([key, { label, color }]) => (
            <li key={key} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-3 rounded" style={{ background: color }} />{label}</li>
          ))}
          {showPlan && <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-5 rounded border border-dashed border-line-strong" />Original plan</li>}
          <li className="flex items-center gap-1.5"><span aria-hidden="true" className="flex h-1.5 w-8 overflow-hidden rounded-full border border-line-strong"><span className="w-1/2 bg-ink" /></span>Days worked, then forecast</li>
        </ul>

        <div className="mt-3 min-h-16 rounded-xl bg-sunken px-4 py-3 text-[13px]" aria-live="polite">
          {detail ? (
            <>
              <p className="font-medium">{detail.task.key} {detail.task.title} <span className="font-normal text-muted">· {namesOf(snapshot, detail.task.assigneeIds)}</span></p>
              <p className="mt-0.5 text-muted">
                Planned {formatDate(detail.task.plannedStart)} to {formatDate(detail.task.plannedFinish)}.{' '}
                {detail.task.actualStart && `Started ${formatDate(detail.task.actualStart)}. `}
                {detail.task.status === 'done' ? 'Finished' : 'Forecast finish'} {formatDate(detail.forecastFinish)}
                {detail.varianceDays ? `, ${difference(detail.varianceDays)}.` : '.'}
              </p>
            </>
          ) : <p className="text-muted">Choose a task to see all its dates.</p>}
        </div>
      </Card>

      <Card fold="closed" title="Dates in detail" hint="Progress, planned and forecast finish for each task">
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Task</th><th>Progress</th><th>Planned finish</th><th>Forecast finish</th><th>Difference</th><th>Owner</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.task.taskId}>
                  <td className="min-w-52">{t.task.key} {t.task.title}</td>
                  <td className="tabular-nums">{Math.round(t.progressPercent)}%</td>
                  <td className="whitespace-nowrap">{formatDate(t.task.plannedFinish)}</td>
                  <td className="whitespace-nowrap">{formatDate(t.forecastFinish)}</td>
                  <td className="whitespace-nowrap">{t.varianceDays === null ? '–' : t.varianceDays === 0 ? 'On plan' : `${workingDays(Math.abs(t.varianceDays))} ${t.varianceDays > 0 ? 'late' : 'early'}`}</td>
                  <td className="whitespace-nowrap">{namesOf(snapshot, t.task.assigneeIds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

interface WeekProps {
  monday: IsoDate; rows: TaskForecast[]; compact: boolean; month: string | null;
  showPlan: boolean; selected: string | null; onSelect(taskId: string): void;
}
function Week({ monday, rows, compact, month, showPlan, selected, onSelect }: WeekProps) {
  const { snapshot, forecast } = useWorkspace().current;
  const days = Array.from({ length: 7 }, (_, i) => addCalendarDays(monday, i));
  const sunday = days[6]!;
  const place = (span: Span, row: number) => {
    const start = Math.max(0, calendarDaysBetween(monday, span.from));
    const end = Math.min(6, calendarDaysBetween(monday, span.to));
    return { gridColumn: `${start + 1} / ${end + 2}`, gridRow: row + 1 };
  };
  const inWeek = (span: Span | null): span is Span => !!span && span.from <= sunday && span.to >= monday;
  const work = packRows(rows.flatMap((t) => { const span = workSpan(t); return inWeek(span) ? [{ t, ...span }] : []; }));
  const plans = packRows(rows.flatMap((t) => {
    const { plannedStart: from, plannedFinish: to } = t.task;
    const span = from && to ? { from, to } : null;
    return inWeek(span) ? [{ t, ...span }] : [];
  }));
  const eventsOn = (day: IsoDate) => [
    ...(forecast.approvedDeadline === day ? [{ text: 'Deadline', style: 'bg-bad-soft text-bad-text' }] : []),
    ...(forecast.predictedFinish === day ? [{ text: 'Forecast finish', style: 'bg-inverse text-on-inverse' }] : []),
    ...forecast.milestones.filter((m) => m.committedDate === day).map((m) => ({ text: m.delayDays ? `${m.name}, late` : m.name, style: m.delayDays ? 'bg-bad-soft text-bad-text' : 'bg-hover text-ink' })),
  ];
  const hasEvents = days.some((d) => eventsOn(d).length);

  return (
    <div className="relative">
      <div aria-hidden="true" className="absolute inset-0 grid grid-cols-7 gap-2">
        {days.map((d) => (
          <span key={d} className={`rounded-2xl ${d === snapshot.asOf ? 'bg-brand-soft' : isWorkingDay(d, snapshot.calendar) ? 'bg-sunken' : 'bg-[repeating-linear-gradient(135deg,var(--color-hover)_0_6px,var(--color-sunken)_6px_12px)]'}`} />
        ))}
      </div>
      <div className={`relative grid content-start gap-2 ${compact ? 'min-h-24 pb-2' : 'min-h-80 pb-3'}`}>
        <div className="grid grid-cols-7 gap-2 text-center">
          {days.map((d) => {
            const today = d === snapshot.asOf;
            const off = !isWorkingDay(d, snapshot.calendar);
            const tone = today ? 'border-inverse bg-inverse text-on-inverse' : `border-line bg-card ${off || (month && !d.startsWith(month)) ? 'text-muted' : ''}`;
            return (
              <p key={d} className={`rounded-2xl border ${tone} ${compact ? 'py-1 text-xs' : 'py-2 text-[13px]'}`}>
                <span className={compact ? 'mr-1' : 'block text-xs uppercase'}>{weekday.format(asDate(d))}</span>
                <span className="font-semibold">{formatDay(d)}</span>
                {!compact && <span className="block text-[11px]">{today ? 'Today' : off ? 'Day off' : '\u00a0'}</span>}
              </p>
            );
          })}
        </div>
        {hasEvents && (
          <div className="grid grid-cols-7 gap-2">
            {days.map((d) => (
              <ul key={d} className="grid min-w-0 content-start gap-1 px-1">
                {eventsOn(d).map((e) => <li key={e.text} className={`rounded-lg px-2 py-1 text-xs font-medium ${e.style}`}>{e.text}</li>)}
              </ul>
            ))}
          </div>
        )}
        <div className={`grid grid-cols-7 gap-x-2 ${compact ? 'gap-y-1' : 'gap-y-2'}`}>
          {work.map(({ t, row, ...span }) => (
            <WorkCard key={t.task.taskId} t={t} span={span} monday={monday} compact={compact} style={place(span, row)} selected={selected === t.task.taskId} onSelect={onSelect} />
          ))}
        </div>
        {!work.length && !compact && <p className="py-6 text-center text-[13px] text-muted">No work in this week.</p>}
        {showPlan && plans.length > 0 && (
          <div className="grid grid-cols-7 gap-x-2 gap-y-1">
            {plans.map(({ t, row, ...span }) => (
              <button
                key={t.task.taskId} style={place(span, row)} onClick={() => onSelect(t.task.taskId)} aria-pressed={selected === t.task.taskId}
                aria-label={`Original plan for ${t.task.key} ${t.task.title}: ${range(span)}`}
                className={`mx-1 min-w-0 truncate rounded-lg border border-dashed px-2 text-left text-xs text-muted ${compact ? 'py-0' : 'py-1'} ${selected === t.task.taskId ? 'border-ink bg-card font-semibold' : 'border-line-strong bg-card/70'}`}
              >
                Plan: {t.task.key}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface WorkCardProps {
  t: TaskForecast; span: Span; monday: IsoDate; compact: boolean; style: { gridColumn: string; gridRow: number };
  selected: boolean; onSelect(taskId: string): void;
}
function WorkCard({ t, span, monday, compact, style, selected, onSelect }: WorkCardProps) {
  const { snapshot } = useWorkspace().current;
  const { task } = t;
  const people = task.assigneeIds.map((id) => personName(snapshot, id));
  const state = stateOf(snapshot, t);
  const look = LOOKS[lookOf(snapshot, t)];
  const sunday = addCalendarDays(monday, 6);
  const shown = { from: span.from < monday ? monday : span.from, to: span.to > sunday ? sunday : span.to };
  const length = calendarDaysBetween(shown.from, shown.to) + 1;
  const worked = task.status === 'done' ? length : task.actualStart ? Math.min(length, Math.max(0, calendarDaysBetween(shown.from, snapshot.asOf))) : 0;
  const strip = (
    <span aria-hidden="true" className="block h-1.5 overflow-hidden rounded-full bg-current/25">
      <span className="block h-full bg-current" style={{ width: `${(worked / length) * 100}%` }} />
    </span>
  );
  return (
    <button
      style={{ ...style, background: look.color, color: look.ink }} aria-pressed={selected} onClick={() => onSelect(task.taskId)}
      aria-label={`${task.key} ${task.title}. ${state}. ${range(span)}. ${namesOf(snapshot, task.assigneeIds)}.`}
      className={`mx-1 min-w-0 text-left hover:brightness-[.97] ${compact ? 'rounded-lg px-2 py-1' : 'flex flex-col gap-2 rounded-2xl p-3'} ${span.from < monday ? 'rounded-l-none' : ''} ${span.to > sunday ? 'rounded-r-none' : ''} ${selected ? 'ring-2 ring-ink ring-offset-2 ring-offset-card' : ''}`}
    >
      {compact ? (
        <>
          <span className="block truncate text-xs"><span className="font-semibold">{task.key}</span> {task.title}</span>
          <span className="mt-1 block">{strip}</span>
        </>
      ) : (
        <>
          <span className="self-start rounded-full bg-current/15 px-2 py-0.5 text-[11px] font-medium"><span style={{ color: look.ink }}>{state}</span></span>
          <span className="text-sm leading-snug font-semibold">{task.title}</span>
          <span className="text-xs">{task.key} · {range(span)}</span>
          <span className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <span className="flex gap-1">
              {people.map((name) => <span key={name} title={name} className="grid size-6 place-items-center rounded-full border border-current text-[10px] font-semibold">{initials(name)}</span>)}
              {!people.length && <span className="text-xs">Unassigned</span>}
            </span>
            <span className="text-xs font-medium">{Math.round(t.progressPercent)}% done{t.varianceDays ? `, ${difference(t.varianceDays)}` : ''}</span>
          </span>
          {strip}
        </>
      )}
    </button>
  );
}
