// Integer noise, the evidence in k private answers, and the bounds on it.
// Checked against content/math/probability/differential-privacy-experiments.

/** One chance in a million, over the noise, that the evidence passes the second bound. */
export const DELTA = 1e-6;

/** The chance of integer noise z: c a^|z| with a = e^-eps. */
export function noiseChance(z: number, eps: number): number {
  const a = Math.exp(-eps);
  return ((1 - a) / (1 + a)) * a ** Math.abs(z);
}

export const noiseSd = (eps: number): number => Math.sqrt(2 * Math.exp(-eps)) / (1 - Math.exp(-eps));
export const noiseSize = (eps: number): number => 1 / Math.sinh(eps);

/** From the logarithm of the odds to a probability. */
export const belief = (t: number): number => 1 / (1 + Math.exp(-t));

/** Chances of b = 0..k when each of k coins falls on the right side with chance p. */
export function binomial(k: number, p: number): number[] {
  const out: number[] = [];
  let log = k * Math.log(1 - p);
  for (let b = 0; b <= k; b++) {
    out.push(Math.exp(log));
    log += Math.log((k - b) / (b + 1)) + Math.log(p / (1 - p));
  }
  return out;
}

/** The evidence that is not passed with chance `at`, smoothed between the steps of the count. */
export function quantile(chances: number[], eps: number, at: number): number {
  const k = chances.length - 1;
  let sum = 0;
  let b = 0;
  while (b < k && sum + chances[b] < at) sum += chances[b++];
  const x = b - 0.5 + (at - sum) / chances[b];
  return eps * (2 * Math.min(k, Math.max(0, x)) - k);
}

/** The least evidence that at least half of all sets of answers stay at or below. */
export function median(k: number, eps: number): number {
  const c = binomial(k, belief(eps));
  let b = 0;
  for (let sum = c[0]; sum < 0.5; sum += c[b]) b++;
  return eps * (2 * b - k);
}

/** Right guesses from even odds by majority, a tie settled by a fair coin. */
export function rightGuess(k: number, eps: number): number {
  const c = binomial(k, belief(eps));
  return c.reduce((s, q, b) => s + (2 * b > k ? q : 2 * b === k ? q / 2 : 0), 0);
}

/** What the evidence passes with chance at most DELTA (Hoeffding), or the plain sum k eps if that is lower. */
export function millionBound(k: number, eps: number): number {
  return Math.min(k * eps, k * eps * Math.tanh(eps / 2) + eps * Math.sqrt(2 * k * Math.log(1 / DELTA)));
}

/** The eps for each of k answers that keeps millionBound at total. */
export function sharedEps(k: number, total: number): number {
  let lo = 0;
  let hi = total;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (millionBound(k, mid) < total) lo = mid;
    else hi = mid;
  }
  return lo;
}
