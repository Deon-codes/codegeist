import { useState } from 'react';
import { Icon } from '../components/icons';
import { Card, Empty, namesOf, RiskBadge, Sources } from '../components/ui';
import { useWorkspace } from '../services/workspace';
import type { Risk } from '../types/forecast';

const LEVELS: Risk['level'][] = ['critical', 'high', 'medium', 'low'];

export function RiskRegister() {
  const { snapshot, forecast } = useWorkspace().current;
  const [level, setLevel] = useState<Risk['level'] | 'all'>('all');
  const shown = forecast.risks.filter((r) => level === 'all' || r.level === level);
  const milestoneName = (id: string) => forecast.milestones.find((m) => m.milestoneId === id)?.name ?? id;
  const count = (l: Risk['level']) => forecast.risks.filter((r) => r.level === l).length;
  return (
    <>
      <Card
        title="At-risk tasks, milestones and projects" hint="Open a risk to see the detail and evidence"
        action={forecast.risks.length > 1 && (
          <label className="flex items-center gap-2 text-[13px] text-muted">
            Level
            <select className="field text-ink" value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
              <option value="all">All ({forecast.risks.length})</option>
              {LEVELS.filter(count).map((l) => <option key={l} value={l}>{l[0]!.toUpperCase() + l.slice(1)} ({count(l)})</option>)}
            </select>
          </label>
        )}
      >
        {shown.length ? (
          <ul className="-my-3 divide-y divide-line">
            {shown.map((r) => (
              <li key={r.riskId}>
                <details className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[16px_76px_minmax(0,1fr)] items-center gap-3 py-3 sm:grid-cols-[16px_76px_minmax(0,1fr)_80px_120px] [&::-webkit-details-marker]:hidden">
                    <Icon name="chevron" className="size-4 text-muted group-open:rotate-90" />
                    <RiskBadge level={r.level} />
                    <span className="font-medium">{r.title}</span>
                    <span className="text-[13px] text-muted max-sm:hidden">{r.taskId ? 'Task' : r.milestoneIds.length ? 'Milestone' : 'Project'}</span>
                    <span className="text-[13px] text-muted max-sm:hidden">{namesOf(snapshot, r.ownerIds)}</span>
                  </summary>
                  <div className="grid gap-1.5 pb-4 pl-7 text-[13px] sm:pl-[116px]">
                    <p className="max-w-prose">{r.detail}</p>
                    <p className="text-muted">Owner: {namesOf(snapshot, r.ownerIds)}{r.taskId && r.milestoneIds.length > 0 && `. Affects ${r.milestoneIds.map(milestoneName).join(', ')}`}</p>
                    <Sources sources={r.sources} />
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ) : forecast.status === 'insufficient_data'
          ? <Empty title="Risks cannot be assessed yet">{forecast.riskReason}</Empty>
          : <Empty title="No risks detected" />}
      </Card>
      {forecast.dataIssues.length > 0 && (
        <Card fold="closed" title={`Data quality (${forecast.dataIssues.length})`} hint="Gaps that make this forecast less certain">
          <ul className="grid gap-2">
            {forecast.dataIssues.map((i) => (
              <li key={i.issueId} className="flex flex-wrap items-baseline gap-2 rounded-xl bg-[#f8fafc] px-3 py-2.5 text-[13px]">
                <span className={`font-semibold ${i.severity === 'blocking' ? 'text-[#b91c1c]' : 'text-muted'}`}>{i.severity === 'blocking' ? 'Stops the forecast' : 'Note'}</span>
                <span className="min-w-0 flex-1 basis-64">{i.message}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
