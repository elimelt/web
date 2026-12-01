// Exact minimization of a 4-variable function on a Karnaugh map: every prime
// implicant, then a cover of the 1s with the fewest terms (ties broken by the
// fewest literals). No DOM, so the tests and the build run it in Node.

/** A cell holds 0, 1 or a don't-care. Index is the minterm 8A + 4B + 2C + D. */
export type Cell = 0 | 1 | "x";
export type Fn = Cell[];

/** A product term: `mask` marks the variables it fixes (bit 3 = A ... bit 0 = D), `value` their values. */
export interface Cube {
  mask: number;
  value: number;
}

export const VARS = ["A", "B", "C", "D"];
/** Gray-code order of a 2-bit axis: 00, 01, 11, 10. */
export const GRAY = [0, 1, 3, 2];

export const contains = (c: Cube, m: number) => (m & c.mask) === c.value;
export const literals = (c: Cube) => [3, 2, 1, 0].filter((b) => (c.mask >> b) & 1).length;
export const cells = (c: Cube) => Array.from({ length: 16 }, (_, m) => m).filter((m) => contains(c, m));

/** All 81 product terms over A, B, C, D. */
export function allCubes(): Cube[] {
  const out: Cube[] = [];
  for (let mask = 0; mask < 16; mask++)
    for (let value = 0; value < 16; value++) if ((value & ~mask) === 0) out.push({ mask, value });
  return out;
}

/** An implicant covers no 0. */
export const isImplicant = (f: Fn, c: Cube) => cells(c).every((m) => f[m] !== 0);

/** Prime implicants that cover at least one 1, largest first. */
export function primes(f: Fn): Cube[] {
  const imp = allCubes().filter((c) => isImplicant(f, c));
  // c is prime unless some other implicant strictly contains it (fixes a subset of its variables, agreeing on them).
  const within = (c: Cube, d: Cube) => d !== c && (d.mask & c.mask) === d.mask && (c.value & d.mask) === d.value;
  return imp
    .filter((c) => !imp.some((d) => within(c, d)))
    .filter((c) => cells(c).some((m) => f[m] === 1))
    .sort((a, b) => literals(a) - literals(b) || b.mask - a.mask || a.value - b.value);
}

export interface Cover {
  terms: Cube[];
  essential: boolean[];
}

/** A minimum cover of the 1s by prime implicants: fewest terms, then fewest literals. */
export function minimize(f: Fn): Cover {
  const ones = f.flatMap((v, m) => (v === 1 ? [m] : []));
  const pis = primes(f);
  let best: Cube[] | null = null;
  let bestCost = [Infinity, Infinity];
  const cost = (t: Cube[]) => [t.length, t.reduce((s, c) => s + literals(c), 0)];
  const better = (a: number[], b: number[]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

  const search = (chosen: Cube[], left: number[]) => {
    const now = cost(chosen);
    if (!left.length) {
      if (better(now, bestCost)) {
        best = [...chosen];
        bestCost = now;
      }
      return;
    }
    if (now[0] + 1 > bestCost[0]) return;
    // Branch on the uncovered 1 with the fewest prime implicants covering it.
    let pick = left[0];
    let options = pis.filter((c) => contains(c, pick));
    for (const m of left) {
      const o = pis.filter((c) => contains(c, m));
      if (o.length < options.length) {
        pick = m;
        options = o;
      }
    }
    for (const c of options) search([...chosen, c], left.filter((m) => !contains(c, m)));
  };
  search([], ones);
  const terms: Cube[] = [...((best ?? []) as Cube[])].sort((a, b) => literals(a) - literals(b) || b.mask - a.mask || b.value - a.value);
  const essential = terms.map((c) => ones.some((m) => contains(c, m) && pis.filter((d) => contains(d, m)).length === 1));
  return { terms, essential };
}

/** Evaluates a sum of products at minterm m. */
export const evaluate = (terms: Cube[], m: number) => (terms.some((c) => contains(c, m)) ? 1 : 0);

/** The literals of a term, A..D, each with whether it is complemented. */
export const termLiterals = (c: Cube) =>
  [3, 2, 1, 0].filter((b) => (c.mask >> b) & 1).map((b) => ({ name: VARS[3 - b], neg: ((c.value >> b) & 1) === 0 }));

/** Plain-text form with primes for complements, for labels and tests: "B'D' + BD". */
export function formula(terms: Cube[]): string {
  if (!terms.length) return "0";
  return terms
    .map((c) => (c.mask === 0 ? "1" : termLiterals(c).map((l) => l.name + (l.neg ? "'" : "")).join("")))
    .join(" + ");
}

const fromList = (ones: number[], xs: number[] = []): Fn =>
  Array.from({ length: 16 }, (_, m) => (ones.includes(m) ? 1 : xs.includes(m) ? "x" : 0));

export interface Preset {
  id: string;
  label: string;
  f: Fn;
}

export const PRESETS: Preset[] = [
  { id: "example", label: "Example", f: fromList([0, 1, 2, 5, 8, 9, 10]) },
  { id: "quad", label: "Redundant quad", f: fromList([1, 5, 6, 7, 11, 12, 13, 15]) },
  { id: "segment", label: "Segment a", f: fromList([0, 2, 3, 5, 6, 7, 8, 9], [10, 11, 12, 13, 14, 15]) },
  { id: "xor", label: "XOR", f: Array.from({ length: 16 }, (_, m) => ((m ^ (m >> 1) ^ (m >> 2) ^ (m >> 3)) & 1) as Cell) },
];

export const presetById = (id?: string) => PRESETS.find((p) => p.id === id) ?? PRESETS[0];
