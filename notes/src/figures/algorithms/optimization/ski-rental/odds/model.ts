// Ski rental in whole days. Renting costs 1 a day and buying costs PRICE. A
// rule is the chance of buying on the morning of each day from 1 to PRICE.

export const PRICE = 10;
export const DAYS = Array.from({ length: PRICE }, (_, i) => i + 1);
/** Height of a full column. */
export const TOP = 20;

/** Rent up to the morning of day `buyOn`, then buy, if the season has not ended. */
export const cost = (buyOn: number, last: number): number => (last < buyOn ? last : buyOn - 1 + PRICE);

export const least = (last: number): number => Math.min(last, PRICE);

export const chances = (weights: readonly number[]): number[] => {
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => w / total);
};

/** Expected cost over the least possible cost, if the season ends after day `last`. */
export const ratio = (p: readonly number[], last: number): number =>
  p.reduce((sum, q, i) => sum + q * cost(i + 1, last), 0) / least(last);

/** For seasons of 1 to PRICE days. Longer ones have the ratio of PRICE days, since every rule has bought by then. */
export const ratios = (p: readonly number[]): number[] => DAYS.map((d) => ratio(p, d));

/** The lowest worst case that any rule can have. */
export const BOUND = 1 / (1 - (1 - 1 / PRICE) ** PRICE);

export const RULES: Record<string, number[]> = {
  best: DAYS.map((d) => TOP * (1 - 1 / PRICE) ** (PRICE - d)),
  equal: DAYS.map(() => 10),
  fixed: DAYS.map((d) => (d === PRICE ? TOP : 0)),
};

/** The weights with one column changed. A rule has to buy on some day, so the last column left can't go to 0. */
export function change(weights: readonly number[], i: number, w: number): number[] {
  const next = [...weights];
  next[i] = Math.min(TOP, Math.max(0, Math.round(w)));
  if (!next.some((v) => v > 0)) next[i] = 1;
  return next;
}

/** The largest ratio and the seasons that have it, to within rounding on the page. */
export function worst(p: readonly number[]): { ratio: number; days: number[] } {
  const all = ratios(p);
  const max = Math.max(...all);
  return { ratio: max, days: DAYS.filter((d) => all[d - 1] > max - 0.005) };
}
