// The join-order figure's model: TPC-H Q5's six relations, independence-based
// cardinality estimates from per-column statistics, true join sizes counted
// on the generated data (join-experiments/tpch_q5.py), the C_out cost of a
// join tree, System R style dynamic programming over subsets, and every
// possible join tree for ranking a tree the reader builds. Pure functions of
// the data, so the build, the browser and the tests agree.

import data from "../../../../../../content/systems/databases/join-experiments/tpch_q5.json";

export const KEYS = ["R", "N", "C", "S", "O", "L"] as const;
export const N = KEYS.length;
export const FULL = (1 << N) - 1;
export const TABLES = ["region", "nation", "customer", "supplier", "orders", "lineitem"];
/** The leaf's second line: the table and Q5's filter on it. */
export const LEAF_NOTE = ["region = ASIA", "nation", "customer", "supplier", "orders in 1994", "lineitem"];

export type Card = (mask: number) => number;

const idx = (k: string): number => KEYS.indexOf(k as (typeof KEYS)[number]);
const stats = data.stats as {
  rows: Record<string, number>;
  distinct: Record<string, number>;
  r_name_distinct: number;
  o_orderdate_min: number;
  o_orderdate_max: number;
  range: number[];
};

interface Edge {
  a: number;
  b: number;
  da: number;
  db: number;
  /** The three nation keys form one equivalence class. */
  nation: boolean;
}

export const EDGES: Edge[] = (data.edges as string[][]).map(([a, ca, b, cb]) => ({
  a: idx(a),
  b: idx(b),
  da: stats.distinct[`${a}.${ca}`],
  db: stats.distinct[`${b}.${cb}`],
  nation: ca.endsWith("nationkey"),
}));

/** Distinct nation keys of C, S and N, the members of the equivalence class. */
const NATION_CLASS: [number, number][] = [
  [idx("C"), stats.distinct["C.c_nationkey"]],
  [idx("S"), stats.distinct["S.s_nationkey"]],
  [idx("N"), stats.distinct["N.n_nationkey"]],
];

export const has = (mask: number, i: number): boolean => ((mask >> i) & 1) === 1;
export const bits = (mask: number): number[] => KEYS.map((_, i) => i).filter((i) => has(mask, i));
export const size = (mask: number): number => bits(mask).length;
export const label = (mask: number): string => bits(mask).map((i) => KEYS[i]).join("");

/** Estimated rows of a base relation after Q5's filter on it. */
export function baseEstimate(i: number): number {
  const rows = stats.rows[KEYS[i]];
  if (KEYS[i] === "R") return rows / stats.r_name_distinct; // equality: 1 / distinct
  if (KEYS[i] === "O") {
    // range: uniform interpolation between the column's min and max
    const [lo, hi] = stats.range;
    return (rows * (hi - lo)) / (stats.o_orderdate_max - stats.o_orderdate_min);
  }
  return rows;
}

/** True when some join predicate links a relation in x to one in y. */
export const linked = (x: number, y: number): boolean =>
  EDGES.some((e) => (has(x, e.a) && has(y, e.b)) || (has(x, e.b) && has(y, e.a)));

export function connected(mask: number): boolean {
  if (!mask) return false;
  let seen = mask & -mask;
  for (;;) {
    let grow = seen;
    for (const e of EDGES) {
      if (has(mask, e.a) && has(mask, e.b) && (has(seen, e.a) || has(seen, e.b))) grow |= (1 << e.a) | (1 << e.b);
    }
    if (grow === seen) return seen === mask;
    seen = grow;
  }
}

/** The connected components of a set of relations, each as a mask. */
export function components(mask: number): number[] {
  const out: number[] = [];
  let rest = mask;
  while (rest) {
    let comp = rest & -rest;
    for (;;) {
      let grow = comp;
      for (const e of EDGES) {
        if (has(rest, e.a) && has(rest, e.b) && (has(comp, e.a) || has(comp, e.b))) grow |= (1 << e.a) | (1 << e.b);
      }
      if (grow === comp) break;
      comp = grow;
    }
    out.push(comp);
    rest &= ~comp;
  }
  return out;
}

/**
 * The estimate a System R style estimator makes for the join of a set of
 * relations: the product of the filtered base estimates and, for every join
 * predicate inside the set, a selectivity of 1 / max(distinct(a), distinct(b)).
 * The nation-key class contributes one factor per member after the first.
 */
export const estimate: Card = (mask) => {
  let rows = 1;
  for (const i of bits(mask)) rows *= baseEstimate(i);
  for (const e of EDGES) if (!e.nation && has(mask, e.a) && has(mask, e.b)) rows /= Math.max(e.da, e.db);
  const present = NATION_CLASS.filter(([i]) => has(mask, i));
  for (let k = 1; k < present.length; k++) rows /= Math.max(present[0][1], present[k][1]);
  return rows;
};

/** True join size, counted on the data; a Cartesian product multiplies its components. */
export const truth: Card = (mask) =>
  components(mask).reduce((acc, comp) => acc * (data.true as Record<string, number>)[label(comp)], 1);

// ---- Join trees.

export type Tree = { leaf: number; mask: number } | { left: Tree; right: Tree; mask: number };

export const leaf = (i: number): Tree => ({ leaf: i, mask: 1 << i });
export const join = (left: Tree, right: Tree): Tree => ({ left, right, mask: left.mask | right.mask });
export const isLeaf = (t: Tree): t is { leaf: number; mask: number } => "leaf" in t;

/** C_out: the sum of the sizes of every join's output. Scans cost nothing. */
export function cost(t: Tree, card: Card): number {
  return isLeaf(t) ? 0 : cost(t.left, card) + cost(t.right, card) + card(t.mask);
}

/** Every join node of a tree, children before parents. */
export function joins(t: Tree): { left: Tree; right: Tree; mask: number }[] {
  return isLeaf(t) ? [] : [...joins(t.left), ...joins(t.right), t];
}

/** True when every join has a base relation as one input (unordered left-deep). */
export const leftDeep = (t: Tree): boolean =>
  isLeaf(t) || ((isLeaf(t.left) || isLeaf(t.right)) && leftDeep(t.left) && leftDeep(t.right));

export const hasCross = (t: Tree): boolean => joins(t).some((j) => !linked(j.left.mask, j.right.mask));

export interface DpEntry {
  mask: number;
  cost: number;
  rows: number;
  left: number;
  right: number;
}

/**
 * Bottom-up dynamic programming over connected subsets, as System R did,
 * but over bushy trees: the best plan for a set is the cheapest split into
 * two connected sets joined by a predicate. No Cartesian products.
 */
export function dp(card: Card): Map<number, DpEntry> {
  const best = new Map<number, DpEntry>();
  for (let i = 0; i < N; i++) best.set(1 << i, { mask: 1 << i, cost: 0, rows: card(1 << i), left: 0, right: 0 });
  const masks = [...Array(FULL + 1).keys()].filter((m) => size(m) >= 2 && connected(m)).sort((a, b) => size(a) - size(b) || a - b);
  for (const mask of masks) {
    const low = mask & -mask;
    let entry: DpEntry | null = null;
    // Each unordered split once: the side holding the lowest relation is the left.
    for (let s = (mask - 1) & mask; s > 0; s = (s - 1) & mask) {
      if (!(s & low)) continue;
      const t = mask ^ s;
      const l = best.get(s);
      const r = best.get(t);
      if (!l || !r || !linked(s, t)) continue;
      const c = l.cost + r.cost + card(mask);
      if (!entry || c < entry.cost) entry = { mask, cost: c, rows: card(mask), left: s, right: t };
    }
    if (entry) best.set(mask, entry);
  }
  return best;
}

/** Rebuilds the tree a DP table holds for a set. */
export function planOf(table: Map<number, DpEntry>, mask: number): Tree {
  const e = table.get(mask)!;
  if (size(mask) === 1) return leaf(bits(mask)[0]);
  return join(planOf(table, e.left), planOf(table, e.right));
}

/** Every unordered join tree over a set of relations, Cartesian products included. */
export function allTrees(mask: number): Tree[] {
  if (size(mask) === 1) return [leaf(bits(mask)[0])];
  const low = mask & -mask;
  const out: Tree[] = [];
  for (let s = (mask - 1) & mask; s > 0; s = (s - 1) & mask) {
    if (!(s & low)) continue;
    for (const l of allTrees(s)) for (const r of allTrees(mask ^ s)) out.push(join(l, r));
  }
  return out;
}

export interface Ranking {
  /** Sorted C_out of every tree. */
  costs: Float64Array;
  /** Sorted C_out of the left-deep trees. */
  leftDeep: Float64Array;
}

export function ranking(card: Card): Ranking {
  const trees = allTrees(FULL);
  const sorted = (xs: number[]) => Float64Array.from(xs).sort();
  return {
    costs: sorted(trees.map((t) => cost(t, card))),
    leftDeep: sorted(trees.filter(leftDeep).map((t) => cost(t, card))),
  };
}

/** 1 + the number of costs strictly below c (ties share a rank). */
export function rankOf(costs: Float64Array, c: number): number {
  let lo = 0;
  let hi = costs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (costs[mid] < c * (1 - 1e-12)) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}
