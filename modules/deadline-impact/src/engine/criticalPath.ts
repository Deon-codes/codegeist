import { EPSILON } from './calendar';
import { topologicalSort, type DependencyGraph } from './dependencyGraph';

export interface CpmTiming {
  earliestStart: number;
  earliestFinish: number;
  latestStart: number;
  latestFinish: number;
  slack: number;
  isCritical: boolean;
}

export interface CpmResult {
  duration: number;
  timings: Map<string, CpmTiming>;
}

/**
 * Critical Path Method: a forward pass for earliest dates, a backward pass for
 * latest dates, and slack = latest start - earliest start.
 * `releases` holds the earliest offset at which a blocked task may start.
 */
export function criticalPathMethod(
  graph: DependencyGraph,
  durations: Map<string, number>,
  releases: Map<string, number> = new Map(),
): CpmResult {
  const { order, hasCycle } = topologicalSort(graph);
  if (hasCycle) throw new Error('Cannot schedule a circular dependency.');

  const start = new Map<string, number>();
  const finish = new Map<string, number>();
  for (const id of order) {
    const ready = graph.predecessors.get(id)!.map((before) => finish.get(before)!);
    const earliest = Math.max(0, releases.get(id) ?? 0, ...ready);
    start.set(id, earliest);
    finish.set(id, earliest + (durations.get(id) ?? 0));
  }
  const duration = Math.max(0, ...finish.values());

  const latestStart = new Map<string, number>();
  const timings = new Map<string, CpmTiming>();
  for (const id of [...order].reverse()) {
    const limits = graph.successors.get(id)!.map((after) => latestStart.get(after)!);
    const latestFinish = Math.min(duration, ...limits);
    const latest = latestFinish - (durations.get(id) ?? 0);
    latestStart.set(id, latest);
    const slack = latest - start.get(id)!;
    timings.set(id, {
      earliestStart: start.get(id)!,
      earliestFinish: finish.get(id)!,
      latestStart: latest,
      latestFinish,
      slack: Math.abs(slack) < EPSILON ? 0 : slack,
      isCritical: slack < EPSILON,
    });
  }
  return { duration, timings };
}
