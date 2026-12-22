import { useEffect, useState } from 'react';
import { Icon } from '../components/icons';
import { Card, Empty, namesOf, PageHeader, personName, Progress, RiskBadge, Status, type Tone } from '../components/ui';
import { formatDate, formatDay, plural, workingDays } from '../engine/format';
import { buildRecoveryPlan } from '../engine/recommendations';
import { useWorkspace } from '../services/workspace';
import type { Commitment } from '../types/shared';
import type { ActionAlert } from './alerts';
import { messageOf, request, useMe } from './auth';
import { completion, isOpen } from './Dashboard';
import { ActionForm, Field, PriorityOptions } from './forms';
import { useLead, type AuditEntry } from './lead';
import { linkTo } from './navigation';

const CONFIRMATION: Record<Commitment['confirmationStatus'], [Tone, string]> = {
  confirmed: ['good', 'Confirmed'], pending: ['warning', 'To confirm'], clarification: ['bad', 'Has a question'], rejected: ['neutral', 'Rejected'],
};
const Confirmation = ({ status }: { status: Commitment['confirmationStatus'] }) => <Status tone={CONFIRMATION[status][0]}>{CONFIRMATION[status][1]}</Status>;

function ProjectPicker() {
  const { entries, current, selectProject } = useWorkspace();
  return (
    <label className="flex items-center gap-2 text-[13px] text-muted">
      Project
      <select className="field text-ink" value={current.snapshot.projectId} onChange={(e) => selectProject(e.target.value)}>
        {entries.map(({ snapshot: s }) => <option key={s.projectId} value={s.projectId}>{s.client}: {s.name}</option>)}
      </select>
    </label>
  );
}
const Page = ({ children }: { children: React.ReactNode }) => <main className="mx-auto max-w-[1440px] px-6 pb-10">{children}</main>;

/** Milestones, commitments and the approved deadline of each project. */
export function ProjectIntelligencePage() {
  const { current: { snapshot: s, forecast: f } } = useWorkspace();
  const { act } = useLead();
  const history = s.deadlines.filter((d) => d.approved).toReversed();
  return (
    <Page>
      <PageHeader title="Project Intelligence" subtitle="Milestones, commitments and the approved deadline"><ProjectPicker /></PageHeader>
      <div key={s.projectId} className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card icon="target" title="Milestones" action={<a className="link text-[13px]" href={linkTo('deadline')}>Open forecast</a>}>
          {f.milestones.length ? (
            <div className="relative overflow-x-auto">
              <table className="table">
                <thead><tr><th>Milestone</th><th>Committed</th><th>Forecast</th><th>Tasks done</th></tr></thead>
                <tbody>
                  {f.milestones.map((m) => {
                    const tasks = f.tasks.filter((t) => m.taskIds.includes(t.task.taskId));
                    return (
                      <tr key={m.milestoneId}>
                        <td className="font-medium">{m.name}</td><td className="whitespace-nowrap">{formatDay(m.committedDate)}</td>
                        <td className="whitespace-nowrap">{m.forecastDate ? formatDay(m.forecastDate) : 'No forecast'}{m.delayDays ? <span className="block text-bad-text">{workingDays(m.delayDays)} late</span> : null}</td>
                        <td><span className="flex items-center gap-2.5 whitespace-nowrap">{tasks.filter((t) => !isOpen(t)).length} of {tasks.length}<Progress percent={completion(tasks)} label={`${m.name} progress`} /></span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No milestones yet" />}
        </Card>
        <Card icon="clock" title="Approved deadline" hint={f.approvedDeadline ? formatDate(f.approvedDeadline) : 'None yet'}>
          <ActionForm submit="Approve new deadline" onSubmit={({ date, reason }) => act(s.projectId, 'deadline', { date, reason })}>
            <div className="col-span-full grid gap-3">
              <Field label="New deadline"><input className="field" type="date" name="date" required /></Field>
              <Field label="Reason"><input className="field" name="reason" required maxLength={500} placeholder="Agreed with the client because…" /></Field>
            </div>
          </ActionForm>
          {history.length > 0 && (
            <ul className="mt-4 grid gap-2 border-t border-line pt-4 text-[13px]">
              {history.map((d) => <li key={d.recordedAt}><span className="font-medium">{formatDate(d.date)}</span><span className="block text-muted">{d.reason}{d.approvedBy && ` · ${d.approvedBy}`}</span></li>)}
            </ul>
          )}
        </Card>
        <div className="col-span-full">
          <Card icon="message" title="Commitments from meetings">
            {s.commitments.length ? (
              <div className="relative overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Commitment</th><th>Owner</th><th>Due</th><th>Source</th><th>Jira</th><th>Status</th></tr></thead>
                  <tbody>
                    {s.commitments.map((c) => (
                      <tr key={c.commitmentId}>
                        <td className="min-w-52 font-medium">{c.title}</td><td className="whitespace-nowrap">{c.assigneeId ? personName(s, c.assigneeId) : 'No owner'}</td><td className="whitespace-nowrap">{c.dueDate ? formatDay(c.dueDate) : 'No date'}</td>
                        <td>{c.sourceReference}</td><td className="whitespace-nowrap">{c.jiraIssueKey ?? '–'}</td><td>{c.status === 'completed' ? <Status tone="good">Done</Status> : <Confirmation status={c.confirmationStatus} />}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty title="No commitments yet">They appear here when a team member records a meeting for this project.</Empty>}
          </Card>
        </div>
      </div>
    </Page>
  );
}

/** Who does what, how much is left, and what is stuck. It shows work, not how people spend their time. */
export function TeamExecutionPage() {
  const { current: { snapshot: s, forecast: f } } = useWorkspace();
  const { projects, act } = useLead();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [person, setPerson] = useState('all');
  useEffect(() => { setEditing(null); setAdding(false); setPerson('all'); }, [s.projectId]);
  const assignments = projects.find((p) => p.projectId === s.projectId)?.assignments ?? [];
  const blockers = s.blockers.filter((b) => !b.resolved);
  const tasks = f.tasks.filter((t) => isOpen(t) && (person === 'all' || t.task.assigneeIds.includes(person)));
  const people = <>{s.people.map((p) => <option key={p.personId} value={p.personId}>{p.name} ({p.team})</option>)}</>;
  return (
    <Page>
      <PageHeader title="Team Execution" subtitle="Assignments, workload and blockers"><ProjectPicker /></PageHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card icon="people" title="Workload" hint="Open work per person">
            <ul className="-my-2.5 divide-y divide-line text-[13px]">
              {s.people.map((p) => {
                const open = f.tasks.filter((t) => isOpen(t) && t.task.assigneeIds.includes(p.personId));
                const hours = open.reduce((sum, t) => sum + t.remainingHours / t.task.assigneeIds.length, 0);
                return (
                  <li key={p.personId} className="flex items-center justify-between gap-3 py-2.5">
                    <span className="font-medium">{p.name}<span className="block font-normal text-muted">{p.team}</span></span>
                    <span className="text-right">{open.length ? `${Math.round(hours)}h left` : 'No open tasks'}<span className="block text-muted">{open.length > 0 && `${plural(open.length, 'task')}, about ${plural(Math.ceil(hours / p.hoursPerDay), 'day')}`}</span></span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card icon="warning" title={`Blockers (${blockers.length})`}>
            {blockers.length ? (
              <ul className="-my-2.5 divide-y divide-line text-[13px]">
                {blockers.map((b) => {
                  const task = s.tasks.find((t) => t.taskId === b.taskId);
                  return <li key={b.blockerId} className="py-2.5"><span className="font-medium">{task?.key} {task?.title}</span><span className="block">{b.description}</span><span className="block text-muted">{b.ownerName}{b.expectedResolution ? `, expected ${formatDay(b.expectedResolution)}` : ', no date yet'}</span></li>;
                })}
              </ul>
            ) : <Empty title="Nothing is blocked" />}
          </Card>
        </div>
        <Card
          icon="check" title="Open assignments"
          action={<div className="flex flex-wrap gap-2"><select aria-label="Person" className="field" value={person} onChange={(e) => setPerson(e.target.value)}><option value="all">Everyone</option>{people}</select><button className="btn btn-primary" aria-expanded={adding} onClick={() => setAdding(!adding)}>Assign task</button></div>}
        >
          {adding && (
            <div className="mb-4 rounded-xl bg-sunken p-4">
              <ActionForm submit="Assign task" onCancel={() => setAdding(false)} onSubmit={async (v) => { await act(s.projectId, 'tasks', { ...v, priority: v.priority || null, estimateHours: Number(v.estimateHours), milestoneId: v.milestoneId || undefined }); setAdding(false); }}>
                <div className="col-span-full"><Field label="Task"><input className="field" name="title" required maxLength={200} /></Field></div>
                <Field label="Owner"><select className="field" name="assigneeId" required defaultValue=""><option value="" disabled>Choose</option>{people}</select></Field>
                <Field label="Due date"><input className="field" type="date" name="dueDate" required /></Field>
                <Field label="Estimate in hours"><input className="field" type="number" min="0.5" max="2000" step="0.5" name="estimateHours" required /></Field>
                <Field label="Priority"><select className="field" name="priority"><option value="">Not set</option><PriorityOptions /></select></Field>
                <Field label="Milestone"><select className="field" name="milestoneId"><option value="">None</option>{s.milestones.map((m) => <option key={m.milestoneId} value={m.milestoneId}>{m.name}</option>)}</select></Field>
              </ActionForm>
            </div>
          )}
          {tasks.length ? (
            <div className="relative overflow-x-auto">
              <table className="table">
                <thead><tr><th>Task</th><th>Owner</th><th>Due</th><th>Priority</th><th>Progress</th><th>Answer</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {tasks.map(({ task: t, progressPercent }) => {
                    const given = assignments.find((a) => a.taskId === t.taskId && t.assigneeIds.includes(a.assigneeId));
                    const due = given?.dueDate ?? t.plannedFinish;
                    if (editing === t.taskId) {
                      return (
                        <tr key={t.taskId}><td colSpan={7}>
                          <p className="mb-3 font-medium">{t.key} {t.title}</p>
                          <ActionForm submit="Save changes" onCancel={() => setEditing(null)} onSubmit={async (v) => {
                            await act(s.projectId, `tasks/${t.taskId}`, {
                              ...(v.assigneeId !== (t.assigneeIds[0] ?? '') && { assigneeId: v.assigneeId }), ...(v.dueDate !== (due ?? '') && { dueDate: v.dueDate }), ...(v.priority !== (given?.priority ?? '') && { priority: v.priority || null }),
                            }, 'PATCH');
                            setEditing(null);
                          }}>
                            <Field label="Owner"><select className="field" name="assigneeId" required defaultValue={t.assigneeIds[0] ?? ''}><option value="" disabled>Choose</option>{people}</select></Field>
                            <Field label="Due date"><input className="field" type="date" name="dueDate" required defaultValue={due ?? ''} /></Field>
                            <Field label="Priority"><select className="field" name="priority" defaultValue={given?.priority ?? ''}><option value="">Not set</option><PriorityOptions /></select></Field>
                          </ActionForm>
                        </td></tr>
                      );
                    }
                    return (
                      <tr key={t.taskId}>
                        <td className="min-w-52"><span className="font-medium">{t.title}</span><span className="block text-muted">{t.key}{given?.correctiveFor && ` · Fixes ${given.correctiveFor}`}</span></td>
                        <td className="whitespace-nowrap">{namesOf(s, t.assigneeIds)}</td><td className="whitespace-nowrap">{due ? formatDay(due) : 'No date'}</td>
                        <td className="capitalize">{given?.priority ?? '–'}</td><td className="tabular-nums">{Math.round(progressPercent)}%</td>
                        <td>{given ? <Confirmation status={given.confirmationStatus} /> : '–'}</td>
                        <td className="text-right"><button className="btn" aria-label={`Change ${t.key}`} onClick={() => setEditing(t.taskId)}>Change</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No open tasks" />}
        </Card>
      </div>
    </Page>
  );
}

const csv = (rows: (string | number)[][]) => rows.map((row) => row.map((value) => {
  const text = String(value);
  // A leading = + - or @ would run as a formula in a spreadsheet.
  return `"${(typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
}).join(',')).join('\r\n');

export function ReportsPage() {
  const { entries } = useWorkspace();
  const { driftReports } = useLead();
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { request<AuditEntry[]>('lead/audit').then(setAudit, (reason) => setError(messageOf(reason))); }, [entries]);
  const rows = entries.map(({ snapshot: s, forecast: f }) => {
    const findings = driftReports[s.projectId]?.[0]?.report.findings;
    return {
      s, f, percent: Math.round(completion(f.tasks)), blockers: s.blockers.filter((b) => !b.resolved).length,
      met: findings ? `${findings.filter((x) => x.verdict === 'Met').length} of ${findings.length}` : 'No data',
      next: buildRecoveryPlan(s, f).steps[0]?.title ?? 'No action needed',
    };
  });
  const download = () => {
    const text = csv([['Project', 'Client', 'Progress %', 'Approved deadline', 'Forecast', 'Working days late', 'Risk', 'Open blockers', 'Scope met', 'Next step'],
      ...rows.map(({ s, f, percent, blockers, met, next }) => [s.name, s.client, percent, f.approvedDeadline ?? '', f.predictedFinish ?? '', f.delayDays ?? '', f.riskLevel, blockers, met, next])]);
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: `chronosync-delivery-${entries[0]!.snapshot.asOf}.csv` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <Page>
      <PageHeader title="Reports & Insights" subtitle="Delivery status and management decisions for the projects you lead"><button className="btn" onClick={download}>Download CSV</button></PageHeader>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <Card icon="brief" title="Delivery report">
          <div className="relative overflow-x-auto">
            <table className="table">
              <thead><tr><th>Project</th><th>Progress</th><th>Deadline</th><th>Forecast</th><th>Risk</th><th>Blockers</th><th>Scope met</th><th>Next step</th></tr></thead>
              <tbody>
                {rows.map(({ s, f, percent, blockers, met, next }) => (
                  <tr key={s.projectId}>
                    <td className="min-w-40 font-medium">{s.name}<span className="block font-normal text-muted">{s.client}</span></td><td>{percent}%</td><td className="whitespace-nowrap">{f.approvedDeadline ? formatDay(f.approvedDeadline) : '–'}</td>
                    <td className="whitespace-nowrap">{f.predictedFinish ? formatDay(f.predictedFinish) : 'No forecast'}{f.delayDays ? <span className="block text-bad-text">{workingDays(f.delayDays)} late</span> : null}</td>
                    <td><RiskBadge level={f.riskLevel} /></td><td>{blockers}</td><td className="whitespace-nowrap">{met}</td><td className="min-w-52">{next}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card icon="clock" title="Audit trail" hint="Every management action, newest first. Entries cannot be changed here.">
          {error ? <p role="alert" className="text-bad-text">{error}</p> : !audit ? <p role="status" className="text-muted">Loading…</p> : audit.length ? (
            <div className="relative overflow-x-auto">
              <table className="table">
                <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Project</th><th>Details</th></tr></thead>
                <tbody>
                  {audit.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap">{new Date(a.at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</td><td className="whitespace-nowrap">{a.actorName}</td><td>{a.action}<span className="block text-muted">{a.target}</span></td>
                      <td>{entries.find((e) => e.snapshot.projectId === a.projectId)?.snapshot.name}</td><td className="min-w-60">{a.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty title="No management actions yet" />}
        </Card>
      </div>
    </Page>
  );
}

const DOT: Record<Tone, string> = { critical: 'bg-critical', bad: 'bg-bad', warning: 'bg-warn', good: 'bg-good', neutral: 'bg-idle' };
export function NotificationsPage({ alerts }: { alerts: ActionAlert[] }) {
  const { entries, selectProject } = useWorkspace();
  return (
    <Page>
      <PageHeader title="Notifications" subtitle="What needs a decision from you" />
      <Card icon="bell" title={`Open alerts (${alerts.length})`}>
        {alerts.length ? (
          <ul className="-my-3 divide-y divide-line">
            {alerts.map((a) => (
              <li key={a.id}>
                <a href={a.href} onClick={() => selectProject(a.projectId)} className="flex items-start gap-3 py-3 text-[13px] hover:[&_strong]:underline">
                  <span aria-hidden="true" className={`mt-1.5 size-[7px] shrink-0 rounded-full ${DOT[a.tone]}`} />
                  <span className="min-w-0 flex-1"><strong className="font-medium">{a.title}</strong><span className="block text-muted">{a.detail}</span></span>
                  <span className="text-muted max-sm:hidden">{entries.find((e) => e.snapshot.projectId === a.projectId)?.snapshot.name}</span>
                  <Icon name="chevron" className="mt-0.5 size-4 text-muted" />
                </a>
              </li>
            ))}
          </ul>
        ) : <Empty title="Nothing needs your attention" />}
      </Card>
    </Page>
  );
}

interface Connection { configured: boolean; jira: boolean; confluence: boolean; googleConfigured?: boolean; google?: boolean; googleCalendar?: boolean }
export function SettingsPage() {
  const me = useMe();
  const { projects, act } = useLead();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invited, setInvited] = useState<{ name: string; link: string | null } | null>(null);
  useEffect(() => { request<Connection>('session').then(setConnection, (reason) => setError(messageOf(reason))); }, []);
  const services = connection ? [
    { name: 'Jira and Confluence', on: connection.jira || connection.confluence, ready: connection.configured, href: '/api/connect' },
    { name: 'Google Meet', on: connection.google, ready: connection.googleConfigured, href: '/api/google/connect' },
    { name: 'Google Calendar', on: connection.googleCalendar, ready: connection.googleConfigured && connection.google, href: '/api/google/calendar/connect' },
  ] : [];
  return (
    <Page>
      <PageHeader title="Integrations & Settings" subtitle={`${me.user.name} · ${me.user.email} · Project lead`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card icon="link" title="Your integrations" hint="Separate from signing in. Each person connects their own accounts.">
          {error ? <p role="alert" className="text-bad-text">{error}</p> : !connection ? <p role="status" className="text-muted">Loading…</p> : (
            <ul className="-my-2.5 divide-y divide-line">
              {services.map((x) => (
                <li key={x.name} className="flex items-center justify-between gap-3 py-3">
                  <span className="font-medium">{x.name}<span className="block"><Status tone={x.on ? 'good' : 'neutral'}>{x.on ? 'Connected' : 'Not connected'}</Status></span></span>
                  {x.ready ? <a className="btn" href={x.href}>{x.on ? 'Reconnect' : 'Connect'}</a> : <span className="text-[13px] text-muted">{x.name === 'Google Calendar' && connection.googleConfigured ? 'Connect Google Meet first' : 'Not set up on the server'}</span>}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card icon="people" title="Invite an employee" hint="They choose their own password. Only the server administrator can add project leads.">
          <ActionForm submit="Create invitation" onSubmit={async ({ projectId, ...person }) => { setInvited(null); const { link } = await act<{ link: string | null }>(projectId!, 'invitations', person); setInvited({ name: person.name!, link }); }}>
            <div className="col-span-full grid gap-3 sm:grid-cols-2">
              <Field label="Name"><input className="field" name="name" required maxLength={100} /></Field>
              <Field label="Work email"><input className="field" type="email" name="email" required /></Field>
              <Field label="Team"><input className="field" name="team" required maxLength={60} placeholder="Backend" /></Field>
              <Field label="Project"><select className="field" name="projectId">{projects.map((p) => <option key={p.projectId} value={p.projectId}>{p.name}</option>)}</select></Field>
            </div>
          </ActionForm>
          {invited && (
            <div role="status" className="mt-4 rounded-xl bg-good-soft p-3.5 text-[13px]">
              {invited.link ? <>Send this link to {invited.name}. It works once, for 7 days.<input aria-label="Invitation link" readOnly className="field mt-2 w-full" value={new URL(invited.link, location.origin).href} onFocus={(e) => e.target.select()} /></> : `${invited.name} already has an account and was added to the project.`}
            </div>
          )}
        </Card>
        <div className="lg:col-span-2">
          <Card icon="folder" title="People in your projects">
            <ul className="-my-2.5 divide-y divide-line text-[13px]">
              {projects.map((p) => <li key={p.projectId} className="py-2.5"><span className="font-medium">{p.name}</span><span className="block text-muted">{p.people.map((x) => x.name).join(', ') || 'Nobody yet'}</span></li>)}
            </ul>
          </Card>
        </div>
      </div>
    </Page>
  );
}
