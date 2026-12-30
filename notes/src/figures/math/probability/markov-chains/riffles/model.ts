// How far a deck is from a random one after some riffles: exactly, and as far
// as the argument with labels can promise.

export const CARDS = 52;
export const RIFFLES = 14;

/** Number of orders of n cards with 0, 1, ... n - 1 breaks (Eulerian numbers). */
export function byBreaks(n: number): bigint[] {
  let row = [1n];
  for (let m = 2; m <= n; m++) row = Array.from({ length: m }, (_, s) => BigInt(s + 1) * (row[s] ?? 0n) + (s ? BigInt(m - s) * row[s - 1] : 0n));
  return row;
}
const choose = (a: bigint, k: number): bigint => {
  let out = 1n;
  for (let i = 0; i < k; i++) out = (out * (a - BigInt(i))) / BigInt(i + 1);
  return out;
};
const factorial = (n: number): bigint => (n < 2 ? 1n : BigInt(n) * factorial(n - 1));

/** Exact total variation distance from uniform after t riffles of n cards. */
export function distance(n: number, t: number): number {
  const labels = 2n ** BigInt(t);
  const runs = labels ** BigInt(n);
  const all = factorial(n);
  let sum = 0n;
  byBreaks(n).forEach((orders, s) => {
    const ways = labels > BigInt(s) ? choose(labels - BigInt(s) + BigInt(n - 1), n) : 0n;
    const gap = ways * all - runs;
    sum += orders * (gap < 0n ? -gap : gap);
  });
  return Number((sum * 1000000n) / (2n * runs * all)) / 1e6;
}

/** Chance that two of n random t-bit labels are equal. */
export function clash(n: number, t: number): number {
  let none = 1;
  for (let i = 0; i < n; i++) none *= Math.max(0, 1 - i / 2 ** t);
  return 1 - none;
}
