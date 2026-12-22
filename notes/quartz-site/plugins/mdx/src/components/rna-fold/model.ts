// The RNA fold's model: the maximum-pairing dynamic program of Kleinberg and
// Tardos section 6.5 (after Nussinov and Jacobson 1980), with a traceback
// that records, for every pair, the table cell whose maximum chose it.
// Indices are 0-based: OPT(i, j) covers bases i..j, and a pair (t, j) needs
// t < j - 4, so at least four bases lie inside it. No DOM.

export const MAX_LEN = 30;
/** Bases 1 to 30 of yeast tRNA-Phe (PDB 1EHZ): the acceptor stem's 5' half and the D arm. */
export const DEFAULT_SEQ = "GCGGAUUUAGCUCAGUUGGGAGAGCGCCAG";

const PARTNER: Record<string, string> = { A: "U", U: "A", C: "G", G: "C" };
export const pairs = (a: string, b: string): boolean => PARTNER[a] === b;

/** Upper case, T read as U, anything but A, C, G, U dropped, at most MAX_LEN bases. */
export const sanitize = (s: string): string =>
  s
    .toUpperCase()
    .replace(/T/g, "U")
    .replace(/[^ACGU]/g, "")
    .slice(0, MAX_LEN);

export interface Fold {
  seq: string;
  n: number;
  /** opt[i][j], 0 when j - i < 5. */
  opt: number[][];
  /** choice[i][j]: -1 when b_j is unpaired in the chosen optimum, else the t it pairs with. */
  choice: number[][];
}

export function fold(seq: string): Fold {
  const n = seq.length;
  const opt = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const choice = Array.from({ length: n }, () => new Array<number>(n).fill(-1));
  for (let len = 6; len <= n; len++) {
    for (let i = 0; i + len - 1 < n; i++) {
      const j = i + len - 1;
      let best = opt[i][j - 1];
      let pick = -1;
      for (let t = i; t < j - 4; t++) {
        if (!pairs(seq[t], seq[j])) continue;
        const v = 1 + (t > i ? opt[i][t - 1] : 0) + opt[t + 1][j - 1];
        if (v > best) {
          best = v;
          pick = t;
        }
      }
      opt[i][j] = best;
      choice[i][j] = pick;
    }
  }
  return { seq, n, opt, choice };
}

export interface Cell {
  i: number;
  j: number;
}

export interface Pair {
  t: number;
  j: number;
  /** The cell whose maximum chose this pair: (i, j) for some i <= t. */
  cell: Cell;
  /** Cells the traceback visited from its start down to that cell, inclusive. */
  path: Cell[];
}

/**
 * Follows the choices from cell (i, j): an unpaired b_j moves to (i, j - 1);
 * a pair (t, j) splits into (i, t - 1) and (t + 1, j - 1).
 */
export function traceback(f: Fold, i = 0, j = f.n - 1): Pair[] {
  const out: Pair[] = [];
  const stack: Array<{ i: number; j: number; path: Cell[] }> = [];
  if (f.n > 0 && i <= j) stack.push({ i, j, path: [{ i, j }] });
  while (stack.length) {
    const c = stack.pop()!;
    let { i: a, j: b } = c;
    let path = c.path;
    while (b - a >= 5 && f.choice[a][b] === -1) {
      b -= 1;
      path = [...path, { i: a, j: b }];
    }
    if (b - a < 5) continue;
    const t = f.choice[a][b];
    out.push({ t, j: b, cell: { i: a, j: b }, path });
    if (t - 1 >= a) stack.push({ i: a, j: t - 1, path: [...path, { i: a, j: t - 1 }] });
    if (b - 1 >= t + 1) stack.push({ i: t + 1, j: b - 1, path: [...path, { i: t + 1, j: b - 1 }] });
  }
  return out.sort((x, y) => x.t - y.t);
}

/** Dot-bracket string of a set of pairs. */
export function dotBracket(n: number, ps: Array<{ t: number; j: number }>): string {
  const s = new Array<string>(n).fill(".");
  for (const p of ps) {
    s[p.t] = "(";
    s[p.j] = ")";
  }
  return s.join("");
}
