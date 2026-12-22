// The stable lattice figure's model: every stable matching of a small
// instance, found by checking all n! matchings, the partial order in which
// one matching is above another when every company likes its partner there
// at least as well, and Gale-Shapley run with either side proposing. Pure
// functions of the preference lists, so the build, the browser and the tests
// compute the same lattice.

/** comp[c] lists students best first; stud[s] lists companies best first. */
export interface Prefs {
  comp: number[][];
  stud: number[][];
}

/** A matching as m[c] = the student matched to company c. */
export type Matching = number[];

export interface Node {
  m: Matching;
  key: string;
  /** Sum over companies of the rank of their partner, 1 for a first choice. */
  compSum: number;
  studSum: number;
  /** Depth in the lattice: the longest chain from the company-optimal matching. */
  level: number;
}

export interface Lattice {
  nodes: Node[];
  /** Cover relations [upper, lower] as node indices: lower is one step down for the companies. */
  covers: [number, number][];
  /** Node indices of the company-proposing and student-proposing Gale-Shapley results. */
  compTop: number;
  studBottom: number;
  total: number;
}

export const ranks = (lists: number[][]): number[][] => lists.map((l) => {
  const r = new Array(l.length);
  l.forEach((x, i) => (r[x] = i));
  return r;
});

export function permutations(n: number): number[][] {
  const out: number[][] = [];
  const cur: number[] = [];
  const used = new Array(n).fill(false);
  const go = () => {
    if (cur.length === n) return void out.push([...cur]);
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(i);
      go();
      cur.pop();
      used[i] = false;
    }
  };
  go();
  return out;
}

export function isStable(p: Prefs, m: Matching, rc = ranks(p.comp), rs = ranks(p.stud)): boolean {
  const n = m.length;
  const partner = new Array(n);
  m.forEach((s, c) => (partner[s] = c));
  for (let c = 0; c < n; c++) {
    for (let s = 0; s < n; s++) {
      if (rc[c][s] < rc[c][m[c]] && rs[s][c] < rs[s][partner[s]]) return false;
    }
  }
  return true;
}

export function stableMatchings(p: Prefs): Matching[] {
  const rc = ranks(p.comp);
  const rs = ranks(p.stud);
  return permutations(p.comp.length).filter((m) => isStable(p, m, rc, rs));
}

/** Deferred acceptance with the given side proposing; returns company -> student either way. */
export function galeShapley(p: Prefs, side: "comp" | "stud"): Matching {
  const prop = side === "comp" ? p.comp : p.stud;
  const recvRank = ranks(side === "comp" ? p.stud : p.comp);
  const n = prop.length;
  const next = new Array(n).fill(0);
  const held = new Array(n).fill(-1); // held[receiver] = proposer
  const free: number[] = [];
  for (let i = n - 1; i >= 0; i--) free.push(i);
  while (free.length) {
    const a = free.pop()!;
    const b = prop[a][next[a]++];
    const cur = held[b];
    if (cur < 0) held[b] = a;
    else if (recvRank[b][a] < recvRank[b][cur]) {
      held[b] = a;
      free.push(cur);
    } else free.push(a);
  }
  const m = new Array(n);
  held.forEach((a, b) => {
    if (side === "comp") m[a] = b;
    else m[b] = a;
  });
  return m;
}

/** True when every company likes its partner in a at least as well as in b. */
export function compAtLeast(rc: number[][], a: Matching, b: Matching): boolean {
  return a.every((s, c) => rc[c][s] <= rc[c][b[c]]);
}

export function lattice(p: Prefs): Lattice {
  const rc = ranks(p.comp);
  const rs = ranks(p.stud);
  const ms = stableMatchings(p);
  const n = p.comp.length;
  const compSum = (m: Matching) => m.reduce((t, s, c) => t + rc[c][s] + 1, 0);
  const studSum = (m: Matching) => m.reduce((t, s, c) => t + rs[s][c] + 1, 0);
  // Sorting by company rank sum puts every matching after all those above it.
  ms.sort((a, b) => compSum(a) - compSum(b) || a.join().localeCompare(b.join()));
  const above = (i: number, j: number) => i !== j && compAtLeast(rc, ms[i], ms[j]);
  const covers: [number, number][] = [];
  for (let i = 0; i < ms.length; i++) {
    for (let j = 0; j < ms.length; j++) {
      if (!above(i, j)) continue;
      let direct = true;
      for (let k = 0; k < ms.length && direct; k++) if (above(i, k) && above(k, j)) direct = false;
      if (direct) covers.push([i, j]);
    }
  }
  const level = new Array(ms.length).fill(0);
  for (let j = 0; j < ms.length; j++) for (const [u, v] of covers) if (v === j) level[j] = Math.max(level[j], level[u] + 1);
  const nodes = ms.map((m, i) => ({ m, key: m.join(""), compSum: compSum(m), studSum: studSum(m), level: level[i] }));
  const find = (m: Matching) => nodes.findIndex((x) => x.key === m.join(""));
  return { nodes, covers, compTop: find(galeShapley(p, "comp")), studBottom: find(galeShapley(p, "stud")), total: factorial(n) };
}

const factorial = (n: number): number => (n <= 1 ? 1 : n * factorial(n - 1));

/** Moves the entry at index `from` of a list to index `to`. */
export function reorder(list: number[], from: number, to: number): number[] {
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** The instance the figure opens on: five stable matchings, two of them side by side. */
export const DEFAULT: Prefs = {
  comp: [
    [1, 2, 3, 0],
    [1, 3, 0, 2],
    [3, 2, 0, 1],
    [3, 0, 1, 2],
  ],
  stud: [
    [1, 2, 3, 0],
    [2, 3, 1, 0],
    [3, 1, 2, 0],
    [0, 2, 3, 1],
  ],
};

/** Knuth's instance with the most stable matchings for n = 4 (ten). */
export const KNUTH: Prefs = {
  comp: [
    [0, 1, 2, 3],
    [1, 0, 3, 2],
    [2, 3, 0, 1],
    [3, 2, 1, 0],
  ],
  stud: [
    [3, 2, 1, 0],
    [2, 3, 0, 1],
    [1, 0, 3, 2],
    [0, 1, 2, 3],
  ],
};

export const clonePrefs = (p: Prefs): Prefs => ({ comp: p.comp.map((l) => [...l]), stud: p.stud.map((l) => [...l]) });
