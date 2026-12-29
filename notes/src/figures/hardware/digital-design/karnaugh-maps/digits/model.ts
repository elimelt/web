// What a seven-segment decoder shows when each segment is minimized on its
// own with 10 to 15 as X. The covers come from minimize.py; the test checks them.

import { cells, parseLoops } from "../model.ts";

export const SEGMENTS: Record<string, { on: number[]; cover: string }> = {
  a: { on: [0, 2, 3, 5, 6, 7, 8, 9], cover: "A, C, BD, B'D'" },
  b: { on: [0, 1, 2, 3, 4, 7, 8, 9], cover: "B', CD, C'D'" },
  c: { on: [0, 1, 3, 4, 5, 6, 7, 8, 9], cover: "B, C', D" },
  d: { on: [0, 2, 3, 5, 6, 8, 9], cover: "A, B'C, B'D', CD', BC'D" },
  e: { on: [0, 2, 6, 8], cover: "B'D', CD'" },
  f: { on: [0, 4, 5, 6, 8, 9], cover: "A, BC', BD', C'D'" },
  g: { on: [2, 3, 4, 5, 6, 8, 9], cover: "A, BC', B'C, CD'" },
};

export const lit = (code: number): string[] =>
  Object.entries(SEGMENTS).filter(([, s]) => parseLoops(s.cover).some((b) => cells(b).includes(code))).map(([name]) => name);
