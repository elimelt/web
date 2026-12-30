// Four-variable Karnaugh maps on a plane that repeats: which cells a loop
// holds, the product it stands for, and whether a set of loops is a shortest
// cover. A cell is its input ABCD read as a number, 0 to 15.

export const NAMES = ["A", "B", "C", "D"] as const;
export const GRAY = [0, 1, 3, 2];
/** The drawing shows one extra row and column on every side: positions -1 to 4. */
export const WINDOW = [-1, 0, 1, 2, 3, 4];

const mod4 = (n: number) => ((n % 4) + 4) % 4;
export const cellAt = (r: number, c: number): number => GRAY[mod4(r)] * 4 + GRAY[mod4(c)];
export const bits = (n: number, width = 4): string => n.toString(2).padStart(width, "0");

export interface Fn {
  on: number[];
  dc: number[];
}

/** A rectangle that wraps: its first row and column, 0 to 3, and its sides, 1, 2 or 4. */
export interface Block {
  r: number;
  c: number;
  h: number;
  w: number;
}

/** A corner-to-corner drag, in window positions. */
export interface Span {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

export interface Literal {
  name: string;
  bar: boolean;
}

/** The block a drag describes, or its sides when they are not 1, 2 or 4. */
export function toBlock(s: Span): Block | { h: number; w: number; r?: undefined } {
  const side = (a: number, b: number) => Math.min(4, Math.abs(a - b) + 1);
  const h = side(s.r0, s.r1);
  const w = side(s.c0, s.c1);
  if (h === 3 || w === 3) return { h, w };
  return { r: h === 4 ? 0 : mod4(Math.min(s.r0, s.r1)), c: w === 4 ? 0 : mod4(Math.min(s.c0, s.c1)), h, w };
}

export function cells(b: Block): number[] {
  const out: number[] = [];
  for (let i = 0; i < b.h; i++) for (let j = 0; j < b.w; j++) out.push(cellAt(b.r + i, b.c + j));
  return out;
}

/** The inputs that all cells of the block share: 1 is plain, 0 is barred. */
export function product(b: Block): Literal[] {
  const all = cells(b);
  return NAMES.flatMap((name, i) => {
    const seen = new Set(all.map((m) => (m >> (3 - i)) & 1));
    return seen.size > 1 ? [] : [{ name, bar: seen.has(0) }];
  });
}

export const id = (b: Block): string => product(b).map((l) => l.name + (l.bar ? "'" : "")).join("") || "1";
export const holds = (big: Block, small: Block): boolean => {
  const has = new Set(cells(big));
  return cells(small).every((m) => has.has(m));
};
export const zerosIn = (b: Block, f: Fn): number[] => cells(b).filter((m) => !f.on.includes(m) && !f.dc.includes(m));

const SIDES: [number, number][] = [0, 1, 2, 3].flatMap((at) => [[at, 1], [at, 2]] as [number, number][]).concat([[0, 4]]);
/** All 81 products of four variables. */
export const BLOCKS: Block[] = SIDES.flatMap(([r, h]) => SIDES.map(([c, w]) => ({ r, c, h, w })));
const BY_ID = new Map(BLOCKS.map((b) => [id(b), b]));

/** "BD, A'C'D" as blocks. */
export const parseLoops = (text: string): Block[] =>
  text.split(",").map((t) => t.trim()).filter(Boolean).map((t) => {
    const b = BY_ID.get(t);
    if (!b) throw new Error(`no product ${t}`);
    return b;
  });

export function primes(f: Fn): Block[] {
  const inside = BLOCKS.filter((b) => zerosIn(b, f).length === 0);
  return inside.filter((b) => !inside.some((o) => o !== b && holds(o, b)) && cells(b).some((m) => f.on.includes(m)));
}

const literals = (b: Block) => product(b).length;
export const count = (loops: Block[]): number => loops.reduce((n, b) => n + literals(b), 0);

/** The fewest literals of any cover: exact, by branching on the first cell still outside. */
export function fewest(f: Fn): number {
  const options = primes(f).map((b) => ({ mask: cells(b).reduce((m, x) => m | (1 << x), 0), cost: literals(b) }));
  const all = f.on.reduce((m, x) => m | (1 << x), 0);
  let best = Infinity;
  const go = (covered: number, cost: number) => {
    if (cost >= best) return;
    const left = all & ~covered;
    if (!left) best = cost;
    else for (const o of options) if (o.mask & left & -left) go(covered | o.mask, cost + o.cost);
  };
  go(0, 0);
  return best;
}

export interface Judged {
  /** Ones no loop holds yet. */
  left: number[];
  literals: number;
  shortest: boolean;
}

export function judge(f: Fn, loops: Block[]): Judged {
  const has = new Set(loops.flatMap(cells));
  const left = f.on.filter((m) => !has.has(m));
  const n = count(loops);
  return { left, literals: n, shortest: !left.length && n === fewest(f) };
}

/** Adds a loop. Smaller loops inside it go; a loop inside another adds nothing. */
export function add(loops: Block[], b: Block): { loops: Block[]; gone: Block[]; inside?: Block } {
  const inside = loops.find((l) => holds(l, b));
  if (inside) return { loops, gone: [], inside };
  const gone = loops.filter((l) => holds(b, l));
  return { loops: [...loops.filter((l) => !gone.includes(l)), b], gone };
}

/** "0, 2, 10-15" as cells, or null when something in it is no cell. */
export function parseCells(text: string): number[] | null {
  const out = new Set<number>();
  for (const word of text.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,2})(?:[-–](\d{1,2}))?$/.exec(word);
    if (!m) return null;
    const from = Number(m[1]);
    const to = Number(m[2] ?? m[1]);
    if (to > 15 || from > to) return null;
    for (let n = from; n <= to; n++) out.add(n);
  }
  return [...out].sort((a, b) => a - b);
}

/** Cells as a reader would type them: "3, 4, 6, 7, 11-15". */
export function cellsText(on: readonly number[]): string {
  const runs: number[][] = [];
  for (const n of on) {
    const last = runs.at(-1);
    if (last && last.at(-1) === n - 1) last.push(n);
    else runs.push([n]);
  }
  return runs.map((r) => (r.length > 2 ? `${r[0]}-${r.at(-1)}` : r.join(", "))).join(", ");
}

/** The maps on the page, each with a shortest cover drawn. */
export const MAPS = {
  corners: { name: "F", on: [0, 1, 2, 5, 8, 9, 10], dc: [], loops: "B'D', B'C', A'C'D" },
  trap: { name: "G", on: [1, 5, 6, 7, 11, 12, 13, 15], dc: [], loops: "A'C'D, ACD, A'BC, ABC'" },
  segment: { name: "a", on: [0, 2, 3, 5, 6, 7, 8, 9], dc: [10, 11, 12, 13, 14, 15], loops: "A, C, BD, B'D'" },
  zeros: { name: "not F", on: [3, 4, 6, 7, 11, 12, 13, 14, 15], dc: [], loops: "CD, BD', AB" },
} as const;
export type MapName = keyof typeof MAPS;

/** Cells an order of rows and columns puts beside a cell, and how many digits each changes. */
export function touching(r: number, c: number, order: number[]): { r: number; c: number; code: number; changed: number }[] {
  const code = (i: number, j: number) => order[mod4(i)] * 4 + order[mod4(j)];
  const me = code(r, c);
  return [[r - 1, c], [r, c + 1], [r + 1, c], [r, c - 1]].map(([i, j]) => ({ r: i, c: j, code: code(i, j), changed: code(i, j) ^ me }));
}
