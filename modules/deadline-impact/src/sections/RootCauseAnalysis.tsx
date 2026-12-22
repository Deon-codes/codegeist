import { Card, Empty, Sources } from '../components/ui';
import { workingDays } from '../engine/format';
import { useWorkspace } from '../services/workspace';
import type { RootCause } from '../types/forecast';

const KIND: Record<RootCause['kind'], string> = {
  behind_plan: 'Work is behind plan', blocker: 'Blocked', late_start: 'Started late', capacity: 'Owner is busy',
};

export function RootCauseAnalysis() {
  const { forecast } = useWorkspace().current;
  const taskOf = (id: string) => forecast.tasks.find((t) => t.task.taskId === id)!.task;
  if (!forecast.rootCauses.length) {
    return <Card><Empty title={forecast.status === 'ok' ? 'No delay to explain' : 'Causes cannot be found yet'}>{forecast.riskReason}</Empty></Card>;
  }
  return (
    <Card title="Where the delay started" hint="A task is listed only for lateness it added, not lateness passed on to it">
      <ol className="grid gap-3">
        {forecast.rootCauses.map((c) => (
          <li key={c.causeId} className="rounded-xl bg-[#f8fafc] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-medium">{taskOf(c.taskId).key} {taskOf(c.taskId).title}</p>
              <p className="text-[13px] font-medium text-[#b91c1c]">Added {workingDays(c.slipDays)}</p>
            </div>
            <p className="mt-1">{KIND[c.kind]}. {c.summary}</p>
            <div className="mt-2 flex flex-wrap gap-x-3 text-[13px]"><span className="text-muted">Evidence</span><Sources sources={c.sources} /></div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
