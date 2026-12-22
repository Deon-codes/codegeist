import { useState } from 'react';
import { App as DriftDashboard } from '../../../project-drift/src/dashboard/App';
import { Card, Empty, PageHeader, personName, Status } from '../components/ui';
import { formatDate } from '../engine/format';
import { useWorkspace } from '../services/workspace';
import { ActionForm, Field, PriorityOptions } from './forms';
import { checkedAt, useLead } from './lead';
import './drift.css';

/** Member 4's dashboard on the shared project data, with the decisions a lead makes about it. */
export function DriftPage() {
  const { entries, current, selectProject } = useWorkspace();
  const { projects, drift, driftReports, act } = useLead();
  const [fixing, setFixing] = useState<string | null>(null);
  const withDrift = entries.filter((e) => drift[e.snapshot.projectId]);
  const chosen = withDrift.find((e) => e === current) ?? withDrift[0];
  if (!chosen) {
    return <main className="mx-auto max-w-[1440px] px-6 pb-10"><PageHeader title="Drift Intelligence" subtitle="Delivered work compared with the approved baseline" /><Empty title="No approved baseline yet">Drift appears here once a project has an approved baseline.</Empty></main>;
  }
  const s = chosen.snapshot;
  const data = drift[s.projectId]!;
  const versions = driftReports[s.projectId];
  const open = versions?.[0]?.report.findings.filter((f) => f.verdict === 'Drift' || f.verdict === 'Missing') ?? [];
  const waiting = data.changeRequests.filter((c) => !c.approvalId);
  const actions = projects.find((p) => p.projectId === s.projectId)?.assignments.filter((a) => a.correctiveFor) ?? [];
  return (
    <div className="mx-auto max-w-[1440px] px-6 pb-10">
      <PageHeader title="Drift Intelligence" subtitle={`${s.name} · Last drift check ${formatDate(checkedAt(data).slice(0, 10))}${s.isDemo ? ' · Demo data, source links are placeholders' : ''}`}>
        {withDrift.length > 1 && <select aria-label="Project" className="field" value={s.projectId} onChange={(e) => selectProject(e.target.value)}>{withDrift.map((e) => <option key={e.snapshot.projectId} value={e.snapshot.projectId}>{e.snapshot.name}</option>)}</select>}
      </PageHeader>
      <div key={s.projectId} className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Card icon="check" title={`Changes waiting for a decision (${waiting.length})`} hint="Approving one creates the next baseline version">
          {waiting.length ? waiting.map((c) => (
            <div key={c.id} className="grid gap-3">
              <p>{c.description}<span className="block text-[13px] text-muted">{c.id} · {c.kind} {c.criterionId}{c.requestedBy && ` · ${c.requestedBy}`}</span></p>
              <ActionForm submit="Record decision" onSubmit={({ decision, note }) => act(s.projectId, `changes/${c.id}`, { decision, note })}>
                <Field label="Decision"><select className="field" name="decision" required defaultValue=""><option value="" disabled>Choose</option><option value="approved">Approve</option><option value="rejected">Reject</option></select></Field>
                <div className="col-span-full"><Field label="Note"><input className="field" name="note" maxLength={500} placeholder="Who agreed, and why" /></Field></div>
              </ActionForm>
            </div>
          )) : <Empty title="No open change requests" />}
        </Card>
        <Card icon="drift" title="Corrective actions" hint="Work that brings delivery back to the baseline">
          {open.length ? (
            <ul className="-my-2.5 divide-y divide-line text-[13px]">
              {open.map((f) => {
                const mine = actions.filter((a) => a.correctiveFor === f.criterionId);
                return (
                  <li key={f.id} className="grid gap-3 py-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <span><span className="font-medium">{f.criterionText}</span><span className="block text-muted">{f.verdict} · {f.criterionId}</span>
                        {mine.map((a) => { const task = s.tasks.find((t) => t.taskId === a.taskId); return <span key={a.taskId} className="block"><Status tone={task?.status === 'done' ? 'good' : 'warning'}>{task?.key} {personName(s, a.assigneeId)}, {task?.status === 'done' ? 'done' : 'in progress'}</Status></span>; })}
                      </span>
                      <button className="btn" aria-expanded={fixing === f.id} onClick={() => setFixing(fixing === f.id ? null : f.id)}>Assign fix</button>
                    </div>
                    {fixing === f.id && (
                      <ActionForm submit="Assign corrective action" onCancel={() => setFixing(null)} onSubmit={async (v) => { await act(s.projectId, 'tasks', { ...v, estimateHours: Number(v.estimateHours), correctiveFor: f.criterionId }); setFixing(null); }}>
                        <div className="col-span-full"><Field label="Task"><input className="field" name="title" required maxLength={200} defaultValue={`Fix: ${f.criterionText}`} /></Field></div>
                        <Field label="Owner"><select className="field" name="assigneeId" required defaultValue=""><option value="" disabled>Choose</option>{s.people.map((p) => <option key={p.personId} value={p.personId}>{p.name}</option>)}</select></Field>
                        <Field label="Due date"><input className="field" type="date" name="dueDate" required /></Field>
                        <Field label="Hours"><input className="field" type="number" min="0.5" max="2000" step="0.5" name="estimateHours" required /></Field>
                        <Field label="Priority"><select className="field" name="priority" defaultValue="high"><PriorityOptions /></select></Field>
                      </ActionForm>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="Nothing to correct" />}
        </Card>
      </div>
      <div className="drift">{versions && <DriftDashboard versions={versions} />}</div>
    </div>
  );
}
