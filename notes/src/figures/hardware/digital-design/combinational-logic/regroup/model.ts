// Three ways to join eight columns' carries. A join takes the span ending at
// column `hi` and the span just below it, and leaves the longer span at `hi`.

export interface Join {
  hi: number;
  lo: number;
  round: number;
}
export type Order = "chain" | "pairs" | "every";
export const COLUMNS = 8;

export function joins(order: Order, n = COLUMNS): Join[] {
  const out: Join[] = [];
  if (order === "chain") for (let i = 1; i < n; i++) out.push({ hi: i, lo: i - 1, round: i });
  else
    for (let d = 1, round = 1; d < n; d *= 2, round++)
      for (let i = n - 1; i >= d; i--) if (order === "every" || (i + 1) % (2 * d) === 0) out.push({ hi: i, lo: i - d, round });
  return out;
}

export const rounds = (js: Join[]): number => Math.max(...js.map((j) => j.round));

/** The lowest column each span reaches down to, after every join. */
export function reach(js: Join[], n = COLUMNS): number[] {
  const low = Array.from({ length: n }, (_, i) => i);
  // Joins of one round read what the round before left.
  for (let r = 1; r <= rounds(js); r++) {
    const was = [...low];
    for (const j of js.filter((q) => q.round === r)) {
      if (was[j.hi] !== j.lo + 1) throw new Error("spans don't touch");
      low[j.hi] = was[j.lo];
    }
  }
  return low;
}
