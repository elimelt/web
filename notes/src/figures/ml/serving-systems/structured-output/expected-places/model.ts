// 1,269 places in the Go blog, each with P(L), the probability the model gave
// to the allowed words, and whose likeliest word is the author's (places.py).

export interface Data { expected: number[]; right: string }
/** Who was right at a place. */
export const NEITHER = 0;
export const FILTER = 1;
export const EXACT = 2;
export const BOTH = 3;

/** The axis is log10 P(L), from 1 in 100,000 to certainty. */
export const LOW = -5;
export const BINS = 50;
export const binOf = (p: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(((Math.log10(p) - LOW) / -LOW) * BINS)));
export const edge = (bin: number): number => 10 ** (LOW + (bin / BINS) * -LOW);

/** For each bin, how many places had each outcome. */
export function bins(d: Data): number[][] {
  const out = Array.from({ length: BINS }, () => [0, 0, 0, 0]);
  d.expected.forEach((p, i) => out[binOf(p)][Number(d.right[i])]++);
  return out;
}

export interface Side { places: number; filter: number; exact: number }
/** How often each picked the author's word on either side of a cut between two bins. */
export function split(b: number[][], cut: number): [Side, Side] {
  const sum = (part: number[][]): Side => {
    const t = [0, 1, 2, 3].map((k) => part.reduce((s, x) => s + x[k], 0));
    const places = t.reduce((s, x) => s + x, 0);
    return { places, filter: places ? (t[FILTER] + t[BOTH]) / places : 0, exact: places ? (t[EXACT] + t[BOTH]) / places : 0 };
  };
  return [sum(b.slice(0, cut)), sum(b.slice(cut))];
}
