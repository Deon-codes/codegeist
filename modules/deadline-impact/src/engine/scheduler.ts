import { EPSILON } from './calendar';
import { criticalPathMethod, type CpmResult } from './criticalPath';
import { buildGraph, type Edge } from './dependencyGraph';

export interface WorkItem {
  id: string;
  duration: number;
  /** Earliest offset at which work may start, for example when a blocker clears. */
  release: number;
  people: string[];
  inProgress: boolean;
  prioritised: boolean;
}

export interface Schedule {
  /** Dates when each person does one task at a time. */
  constrained: CpmResult;
  /** Dates from task order alone, as if nobody were double-booked. */
  unconstrained: CpmResult;
  waitsFor: Map<string, { kind: 'dependency' | 'person' | 'blocker'; id: string }>;
}

/**
 * Basic CPM assumes unlimited people. This schedules one task per person at a
 * time, records the resulting order as extra edges, and runs CPM again on that
 * graph, so slack and the critical path take workload into account.
 *
 * When a person has a choice: manager-prioritised work first, then work already
 * started, then whichever task has the least room to slip.
 */
export function scheduleWork(items: WorkItem[], edges: Edge[]): Schedule {
  const ids = items.map((item) => item.id);
  const graph = buildGraph(ids, edges);
  const durations = new Map(items.map((item) => [item.id, item.duration]));
  const releases = new Map(items.map((item) => [item.id, item.release]));
  const unconstrained = criticalPathMethod(graph, durations, releases);

  const latestStart = (id: string) => unconstrained.timings.get(id)!.latestStart;
  const queue = [...items].sort(
    (a, b) =>
      Number(b.prioritised) - Number(a.prioritised) ||
      Number(b.inProgress) - Number(a.inProgress) ||
      latestStart(a.id) - latestStart(b.id) ||
      b.duration - a.duration ||
      a.id.localeCompare(b.id),
  );

  const finish = new Map<string, number>();
  const lastTask = new Map<string, string>();
  const personEdges: Edge[] = [];
  const waitsFor: Schedule['waitsFor'] = new Map();
  let now = 0;

  while (finish.size < items.length) {
    const next = queue.find((item) => {
      if (finish.has(item.id) || item.release > now + EPSILON) return false;
      const doneBy = (id: string | undefined) =>
        id === undefined || (finish.get(id) ?? Infinity) <= now + EPSILON;
      return graph.predecessors.get(item.id)!.every(doneBy) && item.people.every((p) => doneBy(lastTask.get(p)));
    });

    if (!next) {
      const events = [...finish.values(), ...items.filter((i) => !finish.has(i.id)).map((i) => i.release)];
      now = Math.min(...events.filter((time) => time > now + EPSILON));
      if (!Number.isFinite(now)) throw new Error('The schedule cannot progress.');
      continue;
    }

    const previous = [...new Set(next.people.flatMap((p) => lastTask.get(p) ?? []))];
    if (now > EPSILON) {
      const endsNow = (id: string) => Math.abs(finish.get(id)! - now) <= EPSILON;
      const dependency = graph.predecessors.get(next.id)!.find(endsNow);
      const personTask = previous.find(endsNow);
      if (dependency) waitsFor.set(next.id, { kind: 'dependency', id: dependency });
      else if (Math.abs(next.release - now) <= EPSILON) waitsFor.set(next.id, { kind: 'blocker', id: next.id });
      else if (personTask) waitsFor.set(next.id, { kind: 'person', id: personTask });
    }
    personEdges.push(...previous.map((from) => ({ from, to: next.id })));
    for (const person of next.people) lastTask.set(person, next.id);
    finish.set(next.id, now + next.duration);
  }

  const constrained = criticalPathMethod(buildGraph(ids, [...edges, ...personEdges]), durations, releases);
  return { constrained, unconstrained, waitsFor };
}
