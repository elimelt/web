// A bakery's linear program and the ceiling that a mix of its rules proves.
// Multipliers are whole numbers of thirds, so everything here is exact.
//
//   profit 3x + 2y,  2x + y <= 8 (oven),  x + 2y <= 7 (work),  y <= 3 (buns)

export interface Rule { name: string; x: number; y: number; limit: number }

export const RULES: Rule[] = [
  { name: "oven", x: 2, y: 1, limit: 8 },
  { name: "work", x: 1, y: 2, limit: 7 },
  { name: "buns", x: 0, y: 1, limit: 3 },
];
export const PROFIT = { x: 3, y: 2 };
export const MOST = 9; // three of a rule, in thirds
export const BEST = { value: 13, x: 3, y: 2 };

export interface Mix {
  /** The added-up rule, in thirds: x·(bread) + y·(buns) <= limit. */
  x: number;
  y: number;
  limit: number;
  shortX: boolean;
  shortY: boolean;
  /** Set when the sum covers the profit: the profit it can't pass, in thirds. */
  ceiling: number | null;
}

export function mix(thirds: number[]): Mix {
  const sum = (k: "x" | "y" | "limit") => RULES.reduce((s, r, i) => s + r[k] * thirds[i], 0);
  const x = sum("x"), y = sum("y"), limit = sum("limit");
  const shortX = x < 3 * PROFIT.x, shortY = y < 3 * PROFIT.y;
  return { x, y, limit, shortX, shortY, ceiling: shortX || shortY ? null : limit };
}

/** 4 thirds as "4/3", 6 thirds as "2". */
export const third = (n: number): string => (n % 3 ? `${n}/3` : `${n / 3}`);

/** "4/3 1/3 0" as whole thirds. */
export function parse(state: string): number[] {
  return state.split(" ").map((s) => {
    const [a, b = "1"] = s.split("/");
    return Math.max(0, Math.min(MOST, Math.round((3 * Number(a)) / Number(b))));
  });
}
