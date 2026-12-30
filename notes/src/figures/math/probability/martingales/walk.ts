// 100 simulated experiments of 10,000 sales. Each sale comes from version A
// with chance `share`. Both figures use the same random numbers, so at a share
// of one half they show the same experiments.

export const RUNS = 100;
export const SALES = 10_000;
/** The lead of A is kept after every so many sales. */
export const EVERY = 100;
const SEED = 2;

/** mulberry32: a small seeded generator, the same experiments for everyone. */
export function uniform(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Calls `step` after each sale with the number of sales and how many were A's. */
export function eachSale(run: number, share: number, step: (n: number, a: number) => boolean | void): void {
  const u = uniform(SEED * 1000 + run);
  let a = 0;
  for (let n = 1; n <= SALES; n++) {
    if (u() < share) a++;
    if (step(n, a)) return;
  }
}
