// One graph with costs, and the question the tree asks of an edge: do cheaper
// edges already join its ends?
export type Edge = readonly [cost: number, u: string, v: string];

export const SPOTS: Record<string, readonly [number, number]> = {
  a: [30, 105],
  b: [115, 30],
  c: [115, 180],
  d: [205, 105],
  e: [300, 30],
  f: [300, 180],
};

export const EDGES: readonly Edge[] = [
  [1, 'e', 'f'], [2, 'a', 'c'], [3, 'b', 'd'], [4, 'a', 'b'], [5, 'b', 'c'],
  [6, 'd', 'e'], [7, 'c', 'd'], [8, 'd', 'f'], [9, 'b', 'e'], [10, 'c', 'f'],
];

/** Each vertex that edges cheaper than `limit` reach from u, with the edge it was reached by. */
function reach(u: string, limit: number): Map<string, Edge | null> {
  const seen = new Map<string, Edge | null>([[u, null]]);
  for (const x of seen.keys()) {
    for (const e of EDGES) {
      const y = e[1] === x ? e[2] : e[2] === x ? e[1] : null;
      if (e[0] < limit && y && !seen.has(y)) seen.set(y, e);
    }
  }
  return seen;
}

/** The path between the ends of e over edges cheaper than e, with its dearest edge as cheap as possible. Null if there is none. */
export function cheaperPath(e: Edge): Edge[] | null {
  const limit = EDGES.map(([cost]) => cost).sort((a, b) => a - b).find((cost) => cost <= e[0] && reach(e[1], cost).has(e[2]));
  if (limit === undefined) return null;
  const seen = reach(e[1], limit);
  const path: Edge[] = [];
  for (let at = e[2], by = seen.get(at)!; by; by = seen.get(at)!) {
    path.push(by);
    at = by[1] === at ? by[2] : by[1];
  }
  return path;
}

/** Everything cheaper edges reach from the first end of e. */
export const side = (e: Edge): Set<string> => new Set(reach(e[1], e[0]).keys());

export const tree = (): Edge[] => EDGES.filter((e) => !cheaperPath(e));
