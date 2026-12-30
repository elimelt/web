// The recorded medians of every load that lies inside its store, and the
// conditions that sort the stalled ones from the forwarded ones.

import { GRID } from "./data.ts";

export type Kind = "free" | "forwarded" | "stalled";
export interface Cell { s: number; l: number; d: number; median: number; q1: number; q3: number; kind: Kind }
export interface Row { s: number; l: number; cells: Cell[] }

export const COLUMNS = 64;

/** No median lies between 0.5 and 5 cycles, or between 8.1 and 19.7. */
export const kindOf = (cycles: number): Kind => (cycles < 2.5 ? "free" : cycles < 12 ? "forwarded" : "stalled");

export const ROWS: Row[] = Object.entries(GRID).map(([key, flat]) => {
  const [s, l] = key.split("x").map(Number);
  const cells = Array.from({ length: flat.length / 3 }, (_, d) => {
    const [median, q1, q3] = flat.slice(3 * d);
    return { s, l, d, median, q1, q3, kind: kindOf(median) };
  });
  return { s, l, cells };
});

export const CELLS: Cell[] = ROWS.flatMap((r) => r.cells);

/** The choice "its size" of a condition's number. */
export const SIZE = 0;

/** Conditions on a load from a store of 16 bytes or more. The buttons set the number in each. */
export const CLAUSES = [
  { name: "cross", who: "under 8 bytes", what: "and crosses a multiple of", choices: [4, 8, 16], holds: (l: number, d: number, n: number) => l < 8 && (d % n) + l > n },
  { name: "start", who: "8 bytes or more", what: "and doesn't start at a multiple of", choices: [8, 16, SIZE], holds: (l: number, d: number, n: number) => l >= 8 && d % (n || l) !== 0 },
  { name: "end", who: "under 16 bytes", what: "and ends past byte", choices: [16, 32, 48], holds: (l: number, d: number, n: number) => l < 16 && d + l > n },
] as const;
export type Clause = (typeof CLAUSES)[number]["name"];

/** The number chosen for each condition that is switched on. */
export type Guess = ReadonlyMap<string, number>;

export const blamed = (c: Cell, on: Guess): boolean =>
  c.s > 8 && CLAUSES.some((k) => on.has(k.name) && k.holds(c.l, c.d, on.get(k.name)!));

export interface Score { left: number; wrong: Cell[] }
export const score = (on: Guess): Score => ({
  left: CELLS.filter((c) => c.kind === "stalled" && !blamed(c, on)).length,
  wrong: CELLS.filter((c) => c.kind !== "stalled" && blamed(c, on)),
});

/** "cross 8 start size end 32" as a guess. Unknown names and numbers are left out. */
export function parse(words: string): Map<string, number> {
  const list = words.trim().split(/\s+/);
  const on = new Map<string, number>();
  for (let i = 0; i + 1 < list.length; i += 2) {
    const n = list[i + 1] === "size" ? SIZE : Number(list[i + 1]);
    const clause = CLAUSES.find((k) => k.name === list[i]);
    if (clause && (clause.choices as readonly number[]).includes(n)) on.set(clause.name, n);
  }
  return on;
}

export const find = (s: number, l: number, d: number): Cell | undefined => ROWS.find((r) => r.s === s && r.l === l)?.cells[d];

/** One step in the atlas: along a row, or to the row above or below at the nearest byte. */
export function step(at: Cell, dx: number, dy: number): Cell {
  const i = ROWS.findIndex((r) => r.s === at.s && r.l === at.l);
  const row = ROWS[Math.max(0, Math.min(ROWS.length - 1, i + dy))].cells;
  return row[Math.max(0, Math.min(row.length - 1, at.d + dx))];
}
