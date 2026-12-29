// A wall of 6,400 server calls, 64 of them slow. Cut into pages of k calls
// each, how many pages hold a slow one? The wall has 100 rows of 64 calls, and
// pages of 1, 4 or 16 calls fill a row side by side.

export const COLS = 64;
export const ROWS = 100;
export const CALLS = COLS * ROWS;
export const SLOW = 64;
export const SIZES = [1, 4, 16, 64] as const;
export type Size = (typeof SIZES)[number];
export type Placing = "scattered" | "together";

/** Share of root requests over the loaded p99 at 64 calls, from tail-latency-fanout (the test recomputes it). */
export const RECORDED = 0.062;
/** Rows of the wall that share, rounded. */
export const TOGETHER_ROWS = 6;

/** Mulberry32: a small seeded generator, so everyone sees the same wall. */
export function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** n different whole numbers below max, in ascending order. */
export function choose(n: number, max: number, next: () => number): number[] {
  const picked = new Set<number>();
  while (picked.size < n) picked.add(Math.floor(next() * max));
  return [...picked].sort((a, b) => a - b);
}

/** Every call equally likely to be slow. */
export const scatter = (seed: number): number[] => choose(SLOW, CALLS, random(seed));

/** The same number of slow calls dealt evenly to a few rows. */
export function gather(seed: number, rows = TOGETHER_ROWS): number[] {
  const next = random(seed);
  return choose(rows, ROWS, next).flatMap((row, i) => {
    const n = Math.floor(SLOW / rows) + (i < SLOW % rows ? 1 : 0);
    return choose(n, COLS, next).map((col) => row * COLS + col);
  });
}

/** The pages (by number) that hold at least one slow call. */
export const slowPages = (slow: number[], size: number): number[] => [...new Set(slow.map((c) => Math.floor(c / size)))].sort((a, b) => a - b);

/** Share of pages an even scatter of slow calls spoils on average, each call slow with chance p. */
export const formula = (size: number, p = SLOW / CALLS): number => 1 - (1 - p) ** size;

// Seeds were tried in order until every page size came out within one page in
// a hundred of its average over all scatters; the test holds them to that.
export const WALLS: Record<Placing, number[]> = { scattered: scatter(12), together: gather(5) };
