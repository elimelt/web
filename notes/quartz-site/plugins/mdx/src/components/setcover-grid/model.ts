// The set cover grid's model: an instance is a sets-by-elements incidence
// matrix, each set a bitmask over at most 16 elements. Greedy picks the set
// covering the most uncovered elements (ties to the lower index) and charges
// each element it newly covers 1/f, as in the note's charging proof; the
// exact optimum comes from enumerating every subset of at most 10 sets.
// Elements that no set contains are left out of the universe. No DOM here.

export const MAX_SETS = 10;
export const MAX_ELEMENTS = 16;

export interface Instance {
  /** Number of elements; element j is bit j. */
  n: number;
  sets: number[];
}

export const popcount = (x: number): number => {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
};

export const universe = (inst: Instance): number => inst.sets.reduce((u, s) => u | s, 0);

export interface Pick {
  set: number;
  /** Elements this pick covered for the first time, as a bitmask. */
  covered: number;
  /** How many that is: the f of the charge 1/f. */
  f: number;
}

export function greedy(inst: Instance): Pick[] {
  const target = universe(inst);
  let covered = 0;
  const picks: Pick[] = [];
  while (covered !== target) {
    let best = -1;
    let bestGain = 0;
    inst.sets.forEach((s, i) => {
      const gain = popcount(s & ~covered);
      if (gain > bestGain) {
        best = i;
        bestGain = gain;
      }
    });
    const fresh = inst.sets[best] & ~covered;
    picks.push({ set: best, covered: fresh, f: bestGain });
    covered |= fresh;
  }
  return picks;
}

/** price[j] = 1/f of the pick that first covered element j, or 0 if no set holds j. */
export function prices(inst: Instance, picks: Pick[]): number[] {
  const price = new Array(inst.n).fill(0);
  for (const p of picks) for (let j = 0; j < inst.n; j++) if ((p.covered >> j) & 1) price[j] = 1 / p.f;
  return price;
}

/** A smallest cover, by enumerating subsets in order of size; ties go to the first in index order. */
export function optimum(inst: Instance): number[] {
  const target = universe(inst);
  const m = inst.sets.length;
  let best: number[] | null = null;
  for (let sub = 0; sub < 1 << m; sub++) {
    const size = popcount(sub);
    if (best && size >= best.length) continue;
    let u = 0;
    for (let i = 0; i < m; i++) if ((sub >> i) & 1) u |= inst.sets[i];
    if (u === target) best = Array.from({ length: m }, (_, i) => i).filter((i) => (sub >> i) & 1);
  }
  return best ?? [];
}

export const harmonic = (d: number): number => {
  let h = 0;
  for (let k = 1; k <= d; k++) h += 1 / k;
  return h;
};

/** The total charge greedy put on the elements of set i. */
export const charge = (inst: Instance, price: number[], i: number): number =>
  price.reduce((s, p, j) => s + ((inst.sets[i] >> j) & 1 ? p : 0), 0);

export interface Solved {
  picks: Pick[];
  price: number[];
  opt: number[];
  /** Largest set size, d in H_d. */
  d: number;
  bound: number;
  /** Elements in no set. */
  missing: number[];
}

export function solve(inst: Instance): Solved {
  const picks = greedy(inst);
  const price = prices(inst, picks);
  const opt = optimum(inst);
  const d = Math.max(0, ...inst.sets.map(popcount));
  const u = universe(inst);
  const missing = Array.from({ length: inst.n }, (_, j) => j).filter((j) => !((u >> j) & 1));
  return { picks, price, opt, d, bound: harmonic(d) * opt.length, missing };
}

/**
 * The note's two-row family for m = 3: elements 0-6 are the top row and 7-13
 * the bottom row; the blocks of widths 4, 2 and 1 each cover their columns in
 * both rows.
 */
export function twoRows(m = 3): Instance {
  const cols = 2 ** m - 1;
  const bits = (cs: number[]) => cs.reduce((x, c) => x | (1 << c), 0);
  const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
  const sets = [bits(range(0, cols)), bits(range(cols, 2 * cols))];
  for (let j = m; j >= 1; j--) {
    const lo = 2 ** (j - 1) - 1;
    const hi = 2 ** j - 1;
    sets.push(bits([...range(lo, hi), ...range(cols + lo, cols + hi)]));
  }
  return { n: 2 * cols, sets };
}

export const toggle = (inst: Instance, i: number, j: number): Instance => ({
  n: inst.n,
  sets: inst.sets.map((s, k) => (k === i ? s ^ (1 << j) : s)),
});

export const addSet = (inst: Instance): Instance => (inst.sets.length >= MAX_SETS ? inst : { n: inst.n, sets: [...inst.sets, 0] });
export const removeSet = (inst: Instance): Instance => (inst.sets.length <= 1 ? inst : { n: inst.n, sets: inst.sets.slice(0, -1) });
export const addElement = (inst: Instance): Instance => (inst.n >= MAX_ELEMENTS ? inst : { n: inst.n + 1, sets: inst.sets });
export const removeElement = (inst: Instance): Instance =>
  inst.n <= 1 ? inst : { n: inst.n - 1, sets: inst.sets.map((s) => s & ~(1 << (inst.n - 1))) };

/** Instance as text for a data attribute: "14:127,16256,...". */
export const encode = (inst: Instance): string => `${inst.n}:${inst.sets.join(",")}`;
export function decode(text: string | undefined): Instance | null {
  const m = /^(\d+):([\d,]+)$/.exec(text ?? "");
  if (!m) return null;
  const n = Number(m[1]);
  const sets = m[2].split(",").map(Number);
  if (n < 1 || n > MAX_ELEMENTS || sets.length < 1 || sets.length > MAX_SETS || sets.some((s) => s >= 1 << n)) return null;
  return { n, sets };
}
