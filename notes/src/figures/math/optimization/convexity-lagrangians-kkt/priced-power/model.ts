// Four noisy channels share one unit of power, which is also for sale at a
// price. Power is counted in hundredths, so a division always adds up.

export const NAMES = ["A", "B", "C", "D"];
export const NOISE = [0.3, 0.6, 1.1, 2];
export const UNIT = 100;
export const PRICE = { min: 0.5, max: 2 };

export interface State {
  /** Hundredths of a unit in each channel; what is missing from UNIT is unspent. */
  power: number[];
  price: number;
}

export const START: State = { power: [25, 25, 25, 25], price: 1 };

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

export const carries = (i: number, x: number): number => Math.log(1 + x / NOISE[i]);
export const carried = (power: number[]): number => sum(power.map((n, i) => carries(i, n / UNIT)));
export const unspent = (power: number[]): number => UNIT - sum(power);

/** What channel i buys when it decides alone: enough to stand 1/price high. */
export const bought = (i: number, price: number): number => Math.max(0, 1 / price - NOISE[i]);
const alone = (i: number, x: number, price: number): number => carries(i, x) - price * x;
export const ceiling = (price: number): number => price + sum(NOISE.map((_, i) => alone(i, bought(i, price), price)));

/** How far each channel, and last the unspent power, stays below what this price allows. They add up to ceiling - carried. */
export function missed({ power, price }: State): number[] {
  const channels = power.map((n, i) => Math.max(0, alone(i, bought(i, price), price) - alone(i, n / UNIT, price)));
  return [...channels, (price * unspent(power)) / UNIT];
}

/** Channel i gets n hundredths: first from unspent power, then from the other channels in proportion to what they hold. */
export function setPower(power: number[], i: number, n: number): number[] {
  const want = Math.round(Math.min(UNIT, Math.max(0, n)));
  const next = [...power];
  const short = want - power[i] - unspent(power);
  next[i] = want;
  if (short <= 0) return next;
  const others = sum(power) - power[i];
  const shares = power.map((m, j) => (j === i ? 0 : (m * short) / others));
  const taken = shares.map(Math.floor);
  // Whole hundredths: the largest remainders give the last few.
  const order = shares.map((s, j) => [s - taken[j], j]).sort((a, b) => b[0] - a[0]);
  for (let k = 0, left = short - sum(taken); k < left; k++) taken[order[k][1]]++;
  return next.map((m, j) => m - taken[j]);
}

export const setPrice = (price: number): number => Math.round(Math.min(PRICE.max, Math.max(PRICE.min, price)) * 100) / 100;

/** Reads what a phrase in the text asks for: "0.6 0.4 0 0", "price 0.9", or both. */
export function parse(text: string, from: State): State {
  const [split, price] = text.split("price");
  const parts = split.trim().split(/\s+/).filter(Boolean).map((v) => Math.round(Number(v) * UNIT));
  return { power: parts.length === NOISE.length ? parts : from.power, price: price ? Number(price) : from.price };
}
