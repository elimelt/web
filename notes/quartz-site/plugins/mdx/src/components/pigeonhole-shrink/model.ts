// The pigeonhole shrink figure's model: the recursive procedure that the
// inductive proof of the pigeonhole principle defines. Given n + 1 balls in
// n bins, it looks at the first bin of the current instance and either stops
// (two or more balls), discards the bin with its one ball, or discards the
// empty bin and sets one ball aside, each time leaving m balls in m - 1 bins,
// until a bin with two balls turns up. Pure functions, so the build, the
// browser and the tests run the same code.

export const MIN_BINS = 1;
export const MAX_BINS = 6;
export const DEFAULT_BINS = 5;

export type Case = "base" | "two" | "one" | "empty";

export interface Level {
  /** Original indices of the bins in this instance, in order; bins[0] is its first bin. */
  bins: number[];
  /** Ball counts of those bins in this instance (set-aside balls removed). */
  counts: number[];
  kind: Case;
  /** For an "empty" level, the original index of the bin a ball was set aside from. */
  setAside?: number;
}

export interface Trace {
  levels: Level[];
  /** Original index of the bin the procedure returns. */
  found: number;
}

/** A placement the figure opens on: it passes through all three cases for n >= 5. */
export function defaultPlacement(n: number): number[] {
  const counts = new Array(n).fill(0);
  if (n === 1) return [2];
  counts[0] = 1;
  let placed = 1;
  if (n >= 4) {
    counts[2] = 2;
    placed += 2;
  }
  counts[n - 1] += n + 1 - placed;
  return counts;
}

export const clampBins = (n: unknown): number => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(MAX_BINS, Math.max(MIN_BINS, v)) : DEFAULT_BINS;
};

/**
 * Runs the proof's recursion on a placement of n + 1 balls into n bins.
 * choices[d] picks, for the level at depth d when its first bin is empty,
 * which bin to set a ball aside from (an original index); the proof allows
 * any ball, and without a valid choice the last non-empty bin is used.
 */
export function shrink(placement: number[], choices: (number | undefined)[] = []): Trace {
  const n = placement.length;
  const total = placement.reduce((a, b) => a + b, 0);
  if (n < 1 || total !== n + 1 || placement.some((c) => c < 0 || !Number.isInteger(c))) {
    throw new Error(`need n + 1 = ${n + 1} balls in ${n} bins, got ${total}`);
  }
  const count = [...placement];
  let bins = placement.map((_, i) => i);
  const levels: Level[] = [];
  for (let depth = 0; ; depth++) {
    const counts = bins.map((b) => count[b]);
    const first = bins[0];
    if (bins.length === 1) {
      levels.push({ bins, counts, kind: "base" });
      return { levels, found: first };
    }
    if (count[first] >= 2) {
      levels.push({ bins, counts, kind: "two" });
      return { levels, found: first };
    }
    if (count[first] === 1) {
      levels.push({ bins, counts, kind: "one" });
    } else {
      const rest = bins.slice(1);
      const want = choices[depth];
      const from = want !== undefined && rest.includes(want) && count[want] > 0 ? want : [...rest].reverse().find((b) => count[b] > 0)!;
      levels.push({ bins, counts, kind: "empty", setAside: from });
      count[from] -= 1;
    }
    bins = bins.slice(1);
  }
}

/** Moves one ball from bin `from` to bin `to`; the total stays n + 1. */
export function move(placement: number[], from: number, to: number): number[] {
  if (placement[from] <= 0 || from === to) return placement;
  const next = [...placement];
  next[from] -= 1;
  next[to] += 1;
  return next;
}
