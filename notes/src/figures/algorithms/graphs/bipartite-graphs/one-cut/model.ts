// Painting a graph in two colors outward from one vertex, nearest vertices
// first and neighbors in alphabetical order, with at most one edge cut.
// No DOM: render.ts, client.ts and the tests all run this.

export const VERTICES = [..."abcdefghi"];
/** A line is named by its two ends, in alphabetical order. */
export const EDGES = "ad ae ai bg bh bi cd ci ef eg eh fi".split(" ");

export interface Painting {
  start: string;
  cut: string | null;
  /** 0 or 1 for each vertex the paint reached. */
  side: Record<string, 0 | 1>;
  /** Steps from the start. */
  step: Record<string, number>;
  /** The neighbor each vertex got its color from; none for the start. */
  from: Record<string, string | undefined>;
  /** Lines that join equal colors. */
  clash: string[];
}

export const name = (u: string, v: string): string => (u < v ? u + v : v + u);

const neighbors = (u: string, cut: string | null, lines: string[]): string[] =>
  lines
    .filter((l) => l !== cut && l.includes(u))
    .map((l) => (l[0] === u ? l[1] : l[0]))
    .sort();

export function paint(start: string, cut: string | null = null, lines = EDGES): Painting {
  const p: Painting = { start, cut, side: { [start]: 0 }, step: { [start]: 0 }, from: {}, clash: [] };
  const todo = [start];
  for (const u of todo) {
    for (const v of neighbors(u, cut, lines)) {
      if (!(v in p.side)) {
        p.side[v] = p.side[u] ? 0 : 1;
        p.step[v] = p.step[u] + 1;
        p.from[v] = u;
        todo.push(v);
      } else if (p.side[v] === p.side[u] && !p.clash.includes(name(u, v))) {
        p.clash.push(name(u, v));
      }
    }
  }
  p.clash.sort();
  return p;
}

/** The two routes back from a clashing line to where they meet, and the line itself: a cycle of odd length. */
export function cycleOf(p: Painting, line: string): string[] {
  const route = (v: string | undefined): string[] => (v ? [v, ...route(p.from[v])] : []);
  const [a, b] = [route(line[0]), route(line[1])];
  const meet = a.find((v) => b.includes(v))!;
  return [...a.slice(0, a.indexOf(meet) + 1), ...b.slice(0, b.indexOf(meet)).reverse()];
}

/** The same cycle, written from its first letter towards its smaller neighbor and back to the start. */
export function written(cycle: string[]): string[] {
  const i = cycle.indexOf([...cycle].sort()[0]);
  const round = [...cycle.slice(i), ...cycle.slice(0, i)];
  if (round[1] > round[round.length - 1]) round.splice(1, round.length, ...round.slice(1).reverse());
  return [...round, round[0]];
}

export const edgesOf = (cycle: string[]): string[] => cycle.map((v, i) => name(v, cycle[(i + 1) % cycle.length]));
