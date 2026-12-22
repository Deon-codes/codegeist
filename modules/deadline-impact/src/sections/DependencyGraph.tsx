import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useMemo, useState } from 'react';
import { Card, Empty, Legend, namesOf, oneDecimal } from '../components/ui';
import { buildGraph, topologicalSort } from '../engine/dependencyGraph';
import { cascadeOf } from '../engine/forecast';
import { formatDate, workingDays } from '../engine/format';
import { useWorkspace } from '../services/workspace';
import type { ProjectForecast, TaskForecast } from '../types/forecast';

type TaskNode = Node<{ forecast: TaskForecast; blocked: boolean; chosen: boolean }, 'task'>;

function TaskCard({ data: { forecast: t, blocked, chosen } }: NodeProps<TaskNode>) {
  const done = t.task.status === 'done';
  const tone = done ? 'border-line bg-sunken' : t.isCritical ? 'border-brand bg-brand-soft' : 'border-line-strong bg-card';
  return (
    <div className={`w-52 rounded-xl border-2 px-3 py-2 text-left ${tone} ${chosen ? 'ring-4 ring-sky' : ''}`}>
      <Handle type="target" position={Position.Left} className="!opacity-0" />
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span>{t.task.key}</span>
        <span>{done ? '✓ Done' : blocked ? '⊘ Blocked' : `${Math.round(t.progressPercent)}%`}</span>
      </div>
      <p className="mt-0.5 text-[13px] leading-snug font-medium">{t.task.title}</p>
      <p className="mt-1 text-xs text-muted">{done ? `Finished ${formatDate(t.forecastFinish)}` : t.forecastFinish ? `Finishes ${formatDate(t.forecastFinish)}` : 'No forecast'}</p>
      <Handle type="source" position={Position.Right} className="!opacity-0" />
    </div>
  );
}
const nodeTypes = { task: TaskCard };

/** Column = longest chain before the task. Tasks in a cycle go in the last column. */
function layout(forecast: ProjectForecast): Map<string, { x: number; y: number }> {
  const graph = buildGraph(forecast.tasks.map((t) => t.task.taskId), forecast.dependencies);
  const { order } = topologicalSort(graph);
  const column = new Map<string, number>();
  for (const id of order) column.set(id, Math.max(0, ...graph.predecessors.get(id)!.map((p) => column.get(p)! + 1)));
  const last = Math.max(0, ...column.values()) + 1;
  const filled: number[] = [];
  const critical = new Set(forecast.criticalPath);
  const ids = [...graph.nodes].sort((a, b) => Number(critical.has(b)) - Number(critical.has(a)));
  return new Map(ids.map((id) => {
    const x = column.get(id) ?? last;
    const y = filled[x] ?? 0;
    filled[x] = y + 1;
    // Offset alternate columns so links that skip a column stay visible.
    return [id, { x: x * 290, y: y * 130 + (x % 2) * 65 }];
  }));
}

export function DependencyGraph() {
  const { snapshot, forecast } = useWorkspace().current;
  const open = forecast.tasks.filter((t) => t.task.status !== 'done');
  const [selected, setSelected] = useState(forecast.rootCauses[0]?.taskId ?? forecast.criticalPath[0] ?? open[0]?.task.taskId ?? null);
  const [slip, setSlip] = useState(2);
  const linked = useMemo(() => new Set(forecast.dependencies.flatMap((d) => [d.from, d.to])), [forecast]);
  const positions = useMemo(() => layout({ ...forecast, tasks: forecast.tasks.filter((t) => linked.has(t.task.taskId)) }), [forecast, linked]);
  const target = forecast.tasks.find((t) => t.task.taskId === selected);
  const cascade = useMemo(() => (selected ? cascadeOf(snapshot, forecast, selected, slip) : null), [snapshot, forecast, selected, slip]);
  const keyOf = (id: string) => forecast.tasks.find((t) => t.task.taskId === id)!.task.key;

  const nodes: TaskNode[] = forecast.tasks.filter((t) => linked.has(t.task.taskId)).map((t) => ({
    id: t.task.taskId,
    type: 'task',
    position: positions.get(t.task.taskId)!,
    data: { forecast: t, blocked: snapshot.blockers.some((b) => b.taskId === t.task.taskId && !b.resolved), chosen: t.task.taskId === selected },
    ariaLabel: `${t.task.key} ${t.task.title}`,
  }));
  const onPath = (from: string, to: string) => {
    const i = forecast.criticalPath.indexOf(from);
    return i >= 0 && forecast.criticalPath[i + 1] === to;
  };
  const edges: Edge[] = forecast.dependencies.map((d) => {
    const critical = onPath(d.from, d.to);
    const color = critical ? 'var(--color-brand)' : 'var(--color-idle)';
    return {
      id: d.dependencyId, source: d.from, target: d.to, zIndex: critical ? 1 : 0,
      style: { stroke: color, strokeWidth: critical ? 3 : 1.5, strokeDasharray: d.type === 'soft' ? '6 5' : undefined },
      markerEnd: { type: MarkerType.ArrowClosed, color },
    };
  });
  // The path can also run through a busy person, which is not a link between tasks.
  const personLinks = forecast.criticalPath.slice(1).filter((id) => forecast.tasks.find((t) => t.task.taskId === id)!.waitsFor?.kind === 'person');
  const cycle = forecast.dataIssues.find((i) => i.issueId === 'cycle');

  return (
    <>
      {cycle && <p role="alert" className="rounded-xl bg-warn-soft px-4 py-3 text-[13px] text-warn-text">{cycle.message}</p>}
      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <Card title="Task dependencies" action={<Legend items={[{ label: 'Critical path', color: 'var(--color-brand)' }, { label: 'Must finish first', color: 'var(--color-idle)' }, { label: 'Preferred order', color: 'var(--color-idle)', dashed: true }]} />}>
          {nodes.length ? (
            <div className="h-[460px] overflow-hidden rounded-xl border border-line">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                
                nodeTypes={nodeTypes}
                onNodeClick={(_, node) => setSelected(node.id)}
                onSelectionChange={({ nodes: picked }) => picked[0] && setSelected(picked[0].id)}
                nodesDraggable={false}
                nodesConnectable={false}
                deleteKeyCode={null}
                fitView
                fitViewOptions={{ padding: '6%', maxZoom: 1 }}
                minZoom={0.3}
                preventScrolling={false}
                zoomOnScroll={false}
              >
                <Background color="var(--color-line)" />
                <Controls showInteractive={false} />
              </ReactFlow>
            </div>
          ) : <Empty title="No linked tasks">Add “blocks” links in Jira to see how tasks depend on each other.</Empty>}
          {personLinks.length > 0 && <p className="mt-3 text-[13px] text-muted">{personLinks.map(keyOf).join(', ')} waits for a person who is busy, not for a linked task, so no arrow is drawn.</p>}
        </Card>
        <Card title="Impact of a slip">
          <label className="grid gap-1 text-[13px] text-muted">
            Task
            <select className="field w-full text-ink" value={selected ?? ''} onChange={(e) => setSelected(e.target.value)}>
              {forecast.tasks.map((t) => <option key={t.task.taskId} value={t.task.taskId}>{t.task.key} {t.task.title}</option>)}
            </select>
          </label>
          {target && target.task.status === 'done' && <p className="mt-4 text-[13px] text-muted">This task is finished, so it cannot slip any further.</p>}
          {target && cascade && (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-y-2 text-[13px]">
                <dt className="text-muted">Owner</dt><dd>{namesOf(snapshot, target.task.assigneeIds)}</dd>
                <dt className="text-muted">Work left</dt><dd>{oneDecimal(target.remainingHours)} hours</dd>
                <dt className="text-muted">Slack</dt><dd>{target.isCritical ? 'None' : `${oneDecimal(target.slackDays)} days`}</dd>
              </dl>
              <label className="mt-4 grid gap-1 text-[13px]">
                <span>If it takes {workingDays(slip)} longer</span>
                <input type="range" min={1} max={10} value={slip} onChange={(e) => setSlip(Number(e.target.value))} />
              </label>
              <div className="mt-3 rounded-xl bg-sunken p-3 text-[13px]" aria-live="polite">
                <p className="font-medium">
                  {cascade.projectDays > 0 ? `Delivery moves ${workingDays(cascade.projectDays)}, to ${formatDate(cascade.finish)}.` : 'Delivery date does not change.'}
                </p>
                {cascade.moved.length > 0 && (
                  <ul className="mt-2 grid gap-1 text-muted">
                    {cascade.moved.map((m) => <li key={m.taskId}>{keyOf(m.taskId)} finishes {workingDays(m.days)} later</li>)}
                  </ul>
                )}
              </div>
            </>
          )}
          {target && !cascade && target.task.status !== 'done' && <p className="mt-4 text-[13px] text-muted">Impact cannot be calculated. {forecast.riskReason}</p>}
        </Card>
      </div>
    </>
  );
}
