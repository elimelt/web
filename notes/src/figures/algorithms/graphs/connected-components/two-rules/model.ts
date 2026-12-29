// Eight dots in sets, kept as two forests: the same sets are merged in both,
// and only the rule for which name goes under the other differs.

export const DOTS = "abcdefgh";

/** parent[x] === x for a set's name. */
export type Forest = readonly number[];
export type Rule = "first" | "smaller";

export interface State {
  first: Forest;
  smaller: Forest;
  /** Dots that the last merge put one step farther from their name, in each forest. */
  moved: Record<Rule, readonly number[]>;
}

const all = [...DOTS].map((_, i) => i);
export const APART: State = { first: all, smaller: all, moved: { first: [], smaller: [] } };

export function find(f: Forest, x: number): number {
  while (f[x] !== x) x = f[x];
  return x;
}

export function depth(f: Forest, x: number): number {
  let d = 0;
  for (; f[x] !== x; x = f[x]) d++;
  return d;
}

export const members = (f: Forest, x: number): number[] => all.filter((y) => find(f, y) === find(f, x));

/** The sets, each in order of letters. Both forests hold the same ones. */
export const sets = (s: State): number[][] => all.map((x) => members(s.first, x)).filter((m, x) => m[0] === x);

function link(f: Forest, rule: Rule, x: number, y: number): [Forest, number[]] {
  let a = find(f, x);
  let b = find(f, y);
  if (rule === "smaller" && members(f, a).length > members(f, b).length) [a, b] = [b, a];
  return [f.map((p, i) => (i === a ? b : p)), members(f, a)];
}

/** Merges x's set, the first, with y's, the second. */
export function merge(s: State, x: number, y: number): State {
  if (find(s.first, x) === find(s.first, y)) return s;
  const [first, movedFirst] = link(s.first, "first", x, y);
  const [smaller, movedSmaller] = link(s.smaller, "smaller", x, y);
  return { first, smaller, moved: { first: movedFirst, smaller: movedSmaller } };
}

/** Merges in order: "ab cd ac" is a with b, c with d, then a's set with c's. */
export const play = (merges: string): State => (merges.match(/\w\w/g) ?? []).reduce((s, m) => merge(s, DOTS.indexOf(m[0]), DOTS.indexOf(m[1])), APART);

export const height = (f: Forest): number => Math.max(...all.map((x) => depth(f, x)));
export const total = (f: Forest): number => all.reduce((n, x) => n + depth(f, x), 0);

/** Where each dot is drawn: a column, centered over eight, and its depth. */
export function layout(f: Forest): { x: number; y: number }[] {
  const at: { x: number; y: number }[] = [];
  let next = 0;
  const place = (v: number, y: number): number => {
    const below = all.filter((c) => c !== v && f[c] === v).map((c) => place(c, y + 1));
    const x = below.length ? (below[0] + below[below.length - 1]) / 2 : next++;
    at[v] = { x, y };
    return x;
  };
  for (const v of all) if (f[v] === v) place(v, 0);
  const shift = (all.length - next) / 2;
  return at.map(({ x, y }) => ({ x: x + shift, y }));
}
