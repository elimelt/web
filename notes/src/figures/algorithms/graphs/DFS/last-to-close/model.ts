// Two components, with one edge from C to C′, searched from either side.

type Graph = Record<string, string[]>;
export const C = ["a", "b"];
export const C2 = ["c", "d"];
export const EDGES: Graph = { a: ["b", "c"], b: ["a"], c: ["d"], d: ["c"] };

export interface Bar {
  name: string;
  /** Ticks passed when the vertex opens and when it has closed. */
  open: number;
  close: number;
  /** How many vertices are open around it. */
  depth: number;
}

/** The bars in closing order, with a new start at each vertex still unopened. */
export function bars(starts: string[], graph = EDGES): Bar[] {
  const done: Bar[] = [];
  const seen = new Set<string>();
  let clock = 0;
  const visit = (name: string, depth: number) => {
    seen.add(name);
    const open = clock++;
    for (const v of graph[name]) if (!seen.has(v)) visit(v, depth + 1);
    done.push({ name, open, close: ++clock, depth });
  };
  for (const v of starts) if (!seen.has(v)) visit(v, 0);
  return done;
}
