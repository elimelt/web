// What the figures draw: the model's moments, and the medians and ranges of
// the recorded runs. Run this file to write data.json again:
//   node src/figures/systems/performance/microbenchmarks/prefetch/look-ahead/data.ts

import { readFileSync, writeFileSync } from "node:fs";
import { moment, nsPerElement, type Moment } from "./model.ts";

const FAR = [0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 4096];
export const WORK = [0, 4, 16, 64];
export const AHEAD = FAR.slice(0, 7);
const HERE = new URL(".", import.meta.url);
const SUMMARY = new URL("../../../../../../../content/systems/performance/microbenchmarks/prefetch_bench-summary.json", import.meta.url);

type Stat = { median: number; min: number; max: number };
export interface Point {
  ahead: number;
  ns: number;
  min: number;
  max: number;
}
export interface Data {
  /** By rounds of work: every distance that was timed (2 MB pages, prefetcht0), and the loop with its data in L1. */
  timed: Record<string, { cached: number; points: Point[] }>;
  /** By "work,ahead". */
  model: Record<string, Moment & { ns: number }>;
}

export function build(): Data {
  const runs: Record<string, Stat> = JSON.parse(readFileSync(SUMMARY, "utf8")).pages["2m"];
  const data: Data = { timed: {}, model: {} };
  for (const work of WORK) {
    const points = FAR.map((ahead) => {
      const s = runs[`g:${work}:${ahead}:3`];
      return { ahead, ns: s.median, min: s.min, max: s.max };
    });
    data.timed[work] = { cached: runs[`hot:${work}`].median, points };
    for (const ahead of AHEAD) data.model[`${work},${ahead}`] = { ...moment({ work, ahead }), ns: Number(nsPerElement({ work, ahead }).toFixed(1)) };
  }
  return data;
}

if (process.argv[1]?.endsWith("look-ahead/data.ts")) writeFileSync(new URL("data.json", HERE), `${JSON.stringify(build())}\n`);
