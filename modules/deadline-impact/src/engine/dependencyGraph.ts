export interface Edge {
  from: string;
  to: string;
}

/** Directed graph of "from must finish before to starts". */
export interface DependencyGraph {
  nodes: string[];
  predecessors: Map<string, string[]>;
  successors: Map<string, string[]>;
}

/** Edges that name an unknown node are ignored. Callers report them separately. */
export function buildGraph(nodes: string[], edges: Edge[]): DependencyGraph {
  const predecessors = new Map(nodes.map((id) => [id, [] as string[]]));
  const successors = new Map(nodes.map((id) => [id, [] as string[]]));
  for (const { from, to } of edges) {
    const before = predecessors.get(to);
    const after = successors.get(from);
    if (!before || !after || before.includes(from)) continue;
    before.push(from);
    after.push(to);
  }
  return { nodes: [...nodes], predecessors, successors };
}

/** Kahn's algorithm. `order` leaves out every node in or behind a cycle. */
export function topologicalSort(graph: DependencyGraph): { order: string[]; hasCycle: boolean } {
  const waiting = new Map(graph.nodes.map((id) => [id, graph.predecessors.get(id)!.length]));
  const ready = graph.nodes.filter((id) => waiting.get(id) === 0);
  const order: string[] = [];
  for (let i = 0; i < ready.length; i += 1) {
    const id = ready[i]!;
    order.push(id);
    for (const next of graph.successors.get(id)!) {
      const left = waiting.get(next)! - 1;
      waiting.set(next, left);
      if (left === 0) ready.push(next);
    }
  }
  return { order, hasCycle: order.length < graph.nodes.length };
}

/** One concrete cycle, for example [A, B, A], or null. */
export function findCycle(graph: DependencyGraph): string[] | null {
  const { order } = topologicalSort(graph);
  const sorted = new Set(order);
  const start = graph.nodes.find((id) => !sorted.has(id));
  if (start === undefined) return null;
  // Every unsorted node has an unsorted predecessor, so walking back must repeat.
  const path: string[] = [];
  let current = start;
  while (!path.includes(current)) {
    path.push(current);
    current = graph.predecessors.get(current)!.find((id) => !sorted.has(id))!;
  }
  return [current, ...path.slice(path.indexOf(current)).reverse()];
}

function reach(start: string, next: Map<string, string[]>): string[] {
  const seen = new Set<string>();
  const queue = [...(next.get(start) ?? [])];
  for (let i = 0; i < queue.length; i += 1) {
    const id = queue[i]!;
    if (id === start || seen.has(id)) continue;
    seen.add(id);
    queue.push(...(next.get(id) ?? []));
  }
  return [...seen];
}

export const downstreamOf = (graph: DependencyGraph, id: string): string[] => reach(id, graph.successors);
export const upstreamOf = (graph: DependencyGraph, id: string): string[] => reach(id, graph.predecessors);
