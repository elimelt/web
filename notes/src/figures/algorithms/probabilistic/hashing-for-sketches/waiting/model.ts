// Counting keys by waiting. The strip is a circle of length 1; a register is a
// place on it and sees how far the next hash value lies to its right. With the
// average taken over every place, a gap g contributes a triangle of area g²/2,
// and the count is one over the total.

export const N = 64;

/** 0..n-1 times a, wrapped, sorted. */
export function multiplied(a: number, n = N): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push((i * a) % 1);
  return out.sort((x, y) => x - y);
}

/** SplitMix64, the top 53 bits as a fraction. The seed is the number of keys, not a chosen one. */
export function randomPoints(n = N, seed = 64n): number[] {
  const mask = (1n << 64n) - 1n;
  const out: number[] = [];
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s + 0x9e3779b97f4a7c15n) & mask;
    let z = s;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & mask;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & mask;
    out.push(Number((z ^ (z >> 31n)) >> 11n) / 2 ** 53);
  }
  return out.sort((x, y) => x - y);
}

/** Gap after each point of a sorted list, the last one round the end. */
export const gaps = (points: number[]): number[] => points.map((p, i) => (i + 1 < points.length ? points[i + 1] : points[0] + 1) - p);

/** One over the average wait. */
export const countBy = (points: number[]): number => 2 / gaps(points).reduce((sum, g) => sum + g * g, 0);

/** Pairs among 0..n-1 that a multiplier puts less than d apart. */
export function closePairs(a: number, d = 1 / N, n = N): number {
  let pairs = 0;
  for (let k = 1; k < n; k++) {
    const f = (k * a) % 1;
    if (Math.min(f, 1 - f) < d) pairs += n - k;
  }
  return pairs;
}
