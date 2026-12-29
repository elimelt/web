// A graph on which "take the vertex with the most ties left" does badly. Below
// stand k vertices that cover everything. For i = 2..k, floor(k / i) vertices
// above are each tied to i of them, no two of the same i to the same one.

export interface Trap {
  below: number;
  /** For each vertex above, the vertices below that it is tied to. */
  above: number[][];
}

export function trap(k: number): Trap {
  const above: number[][] = [];
  for (let i = k; i >= 2; i--) for (let b = 0; b < Math.floor(k / i); b++) above.push(Array.from({ length: i }, (_, j) => b * i + j));
  return { below: k, above };
}

export interface Pick {
  side: "above" | "below";
  index: number;
  ties: number;
  /** The most ties left on the other side at that moment. */
  rival: number;
}

/** Busiest first, with ties between the two sides broken in favour of `side`. */
export function busiestFirst({ below, above }: Trap, side: Pick["side"]): Pick[] {
  let edges = above.flatMap((to, a) => to.map((b) => [a, b] as const));
  const picks: Pick[] = [];
  while (edges.length) {
    const up = above.map((_, a) => edges.filter((e) => e[0] === a).length);
    const down = Array.from({ length: below }, (_, b) => edges.filter((e) => e[1] === b).length);
    const [hi, lo] = [Math.max(...up), Math.max(...down)];
    const takeUp = hi > lo || (hi === lo && side === "above");
    const index = takeUp ? up.indexOf(hi) : down.indexOf(lo);
    picks.push({ side: takeUp ? "above" : "below", index, ties: takeUp ? hi : lo, rival: takeUp ? lo : hi });
    edges = edges.filter((e) => e[takeUp ? 0 : 1] !== index);
  }
  return picks;
}
