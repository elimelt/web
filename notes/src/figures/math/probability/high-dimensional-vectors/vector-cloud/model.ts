// 300 random normal vectors in d dimensions, each reduced to its length and its
// angle with one more random vector, the arrow. The normal cloud looks the same
// from every side, so the arrow may be taken as the first axis. A vector is then
// drawn at (X1, sqrt(X2² + ... + Xd²)), where X1 is a normal number and the root
// is independent of it and has the chi distribution with d - 1 degrees of freedom.
// Every dot keeps its two uniform numbers for all d, so the slider moves it.

export const DOTS = 300;
export const SIZES = [2, 3, 4, 6, 10, 20, 50, 100, 200, 400, 768, 1536, 3072];

const logGammaCache = new Map<number, number>();
/** ln Γ(a) for a that is a multiple of 1/2, by the recurrence from Γ(1/2) or Γ(1). */
export function logGamma(a: number): number {
  let known = logGammaCache.get(a);
  if (known === undefined) {
    known = a % 1 ? Math.log(Math.PI) / 2 : 0;
    for (let x = a % 1 || 1; x < a; x++) known += Math.log(x);
    logGammaCache.set(a, known);
  }
  return known;
}

/** P(a normal vector in k dimensions is shorter than r): the regularized lower gamma function P(k/2, r²/2). */
export function shorter(k: number, r: number): number {
  const a = k / 2;
  const x = (r * r) / 2;
  if (x <= 0) return 0;
  const front = Math.exp(a * Math.log(x) - x - logGamma(a));
  if (x < a + 1) {
    let term = 1 / a;
    let sum = term;
    for (let i = 1; term > sum * 1e-13; i++) {
      term *= x / (a + i);
      sum += term;
    }
    return front * sum;
  }
  // Lentz's continued fraction for the upper part.
  let b = x + 1 - a;
  let c = 1e300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = 1 / (an * d + b);
    c = b + an / c;
    h *= d * c;
    if (Math.abs(d * c - 1) < 1e-12) break;
  }
  return 1 - front * h;
}

/** The length that a share u of normal vectors in k dimensions stay below. */
export function lengthAt(k: number, u: number): number {
  let lo = 0;
  let hi = Math.sqrt(k) + 9;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (shorter(k, mid) < u) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The angle from 90°, in degrees, that a share of random directions stays within: the area under sin^(d-2). */
export function within(d: number, share: number): number {
  const steps = 60000;
  const h = Math.PI / 2 / steps;
  const f = (i: number) => (d === 2 ? 1 : Math.cos(i * h) ** (d - 2));
  let whole = 0;
  for (let i = 0; i < steps; i++) whole += (f(i) + f(i + 1)) / 2;
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const next = (f(i) + f(i + 1)) / 2;
    if (sum + next >= share * whole) return ((i + (share * whole - sum) / next) * h * 180) / Math.PI;
    sum += next;
  }
  return 90;
}

/** mulberry32 */
function uniform(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const next = uniform(20);
const LUCK = Array.from({ length: DOTS }, () => {
  const u = next();
  const along = (u < 0.5 ? -1 : 1) * lengthAt(1, Math.abs(2 * u - 1));
  return { along, rest: next() };
});

export interface Cloud {
  /** Per dot, along the arrow and across it, in units of sqrt(d). */
  dots: [number, number][];
  /** 95% of angles are this close to 90°. */
  off: number;
  /** 95% of lengths, in units of sqrt(d). */
  short: number;
  long: number;
}

const made = new Map<number, Cloud>();
export function cloud(d: number): Cloud {
  let c = made.get(d);
  if (!c) {
    const root = Math.sqrt(d);
    c = {
      dots: LUCK.map(({ along, rest }) => [along / root, lengthAt(d - 1, rest) / root]),
      off: within(d, 0.95),
      short: lengthAt(d, 0.025) / root,
      long: lengthAt(d, 0.975) / root,
    };
    made.set(d, c);
  }
  return c;
}
