// The sum of n independent draws from a distribution on 0, 1, ..., 11, worked out
// exactly by convolution, and how far it is from the normal curve.

export const VALUES = 12;
export const TOP = 20;
export const COUNTS = [2, 4, 16, 64] as const;

export const SHAPES: Record<string, number[]> = {
  humps: [2, 9, 16, 11, 4, 1, 0, 1, 3, 6, 4, 1],
  coin: [0, 0, 0, 15, 0, 0, 0, 0, 15, 0, 0, 0],
  rare: [20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
};

const SQRT_2PI = Math.sqrt(2 * Math.PI);
export const density = (x: number): number => Math.exp((-x * x) / 2) / SQRT_2PI;

/** The normal distribution function, from its power series. */
export function normal(x: number): number {
  if (x < -8) return 0;
  if (x > 8) return 1;
  let sum = x;
  for (let term = x, k = 3; Math.abs(term) > 1e-17 && k < 400; k += 2) {
    term *= (x * x) / k;
    sum += term;
  }
  return 0.5 + density(x) * sum;
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** How far apart the possible values are, with the lowest first: 3 and 8 give 0 and 1. */
export function reduce(weights: readonly number[]): number[] {
  const used = weights.flatMap((w, i) => (w > 0 ? [i] : []));
  if (used.length < 2) return used.length ? [1] : [];
  const first = used[0];
  const step = used.reduce((g, i) => gcd(g, i - first), 0);
  const total = weights.reduce((a, b) => a + b, 0);
  return Array.from({ length: (used[used.length - 1] - first) / step + 1 }, (_, i) => weights[first + i * step] / total);
}

function convolve(a: readonly number[], b: readonly number[]): number[] {
  const out = new Array<number>(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  return out;
}

export interface Sum {
  /** Chance of each possible total, in steps of one spacing. */
  chance: number[];
  mean: number;
  sd: number;
}

/** Null if every draw is the same: such a sum has no spread to measure by. */
export function sumOf(weights: readonly number[], n: number): Sum | null {
  const one = reduce(weights);
  if (one.length < 2) return null;
  let chance = [1];
  let square = one;
  for (let m = n; m; m >>= 1) {
    if (m & 1) chance = convolve(chance, square);
    if (m > 1) square = convolve(square, square);
  }
  const mean = one.reduce((s, p, i) => s + p * i, 0);
  const variance = one.reduce((s, p, i) => s + p * (i - mean) ** 2, 0);
  return { chance, mean: n * mean, sd: Math.sqrt(n * variance) };
}

/** The bars as [left edge, right edge, height], in standard deviations from the mean. Their area is 1. */
export const bars = ({ chance, mean, sd }: Sum): [number, number, number][] => chance.map((p, k) => [(k - 0.5 - mean) / sd, (k + 0.5 - mean) / sd, p * sd]);

/** The largest difference, over all lines, of the bars' area and the curve's area left of the line. */
export function gap(sum: Sum): number {
  let left = 0;
  let worst = 0;
  const look = (x: number, area: number) => (worst = Math.max(worst, Math.abs(area - normal(x))));
  for (const [a, b, height] of bars(sum)) {
    look(a, left);
    // Inside a bar the difference turns where bar and curve are equally high.
    if (height > 0 && height < density(0)) {
      const z = Math.sqrt(-2 * Math.log(height * SQRT_2PI));
      for (const x of [-z, z]) if (x > a && x < b) look(x, left + height * (x - a));
    }
    left += height * (b - a);
    look(b, left);
  }
  return worst;
}
