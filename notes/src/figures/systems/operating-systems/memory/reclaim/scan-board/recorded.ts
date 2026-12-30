// What the kernel did, for every schedule the board allows: reclaim-experiments/pack.py says how it is written.

import data from "./recorded.json" with { type: "json" };

const runs = data as { lists: Record<string, string>; gens: Record<string, string> };

/** Share of the hot file in memory after every 8 MB of the scan. */
export function recorded(which: "lists" | "gens", reads: number[]): number[] {
  const at = [...reads].sort((a, b) => a - b).join(",");
  const s = runs[which][at];
  if (!s) throw new Error(`no recording of ${which} ${at}`);
  return [...s].map((c) => (c.charCodeAt(0) - 35) / 48);
}
export const schedules = (which: "lists" | "gens"): number[][] => Object.keys(runs[which]).map((k) => k.split(",").map(Number));
