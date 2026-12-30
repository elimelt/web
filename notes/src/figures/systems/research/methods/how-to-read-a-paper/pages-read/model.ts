// The lines of Lampson's "Hints for Computer System Design" (1983 text, 27 pages),
// and which of them each way of starting the paper reads. No text, only places.

import data from "./pages.json" with { type: "json" };

export interface Line { kind: string; page: number; x0: number; y: number; x1: number; words: number }
export type Way = "first" | "top";
export const WAYS: Way[] = ["first", "top"];

export const PAGES: Line[][] = data.pages.map((lines, i) =>
  lines.map(([kind, x0, y, x1, words]) => ({ kind: data.kinds[kind], page: i + 1, x0, y, x1, words })),
);

const FIRST = new Set(["title", "abstract", "introduction", "heading", "conclusion"]);
export const STOP = 4;

export function reads(way: Way, line: Line): "read" | "glance" | "skip" {
  if (way === "top") return line.page <= STOP ? "read" : "skip";
  if (FIRST.has(line.kind)) return "read";
  return line.kind === "references" ? "glance" : "skip";
}

export const words = (test: (line: Line) => boolean): number =>
  PAGES.flat().filter(test).reduce((sum, line) => sum + line.words, 0);

export const TOTAL = words(() => true);
export const wordsRead = (way: Way): number => words((line) => reads(way, line) === "read");
