// Five loops' DRAM bandwidth, counted by whichever lines the reader picks.

import dram from "./dram.json" with { type: "json" };

/** r: read by the loop. f: fetched only because the loop writes there. w: written. */
export type Kind = "r" | "f" | "w";
export const KINDS: Kind[] = ["r", "f", "w"];

export interface Kernel { id: string; code: string; how: string; lines: [Kind, string][] }
export const KERNELS: Kernel[] = [
  { id: "read", code: "sum += a[i]", how: "", lines: [["r", "a"]] },
  { id: "copy", code: "c[i] = a[i]", how: "", lines: [["r", "a"], ["f", "c"], ["w", "c"]] },
  { id: "copy-nt", code: "c[i] = a[i]", how: "streaming", lines: [["r", "a"], ["w", "c"]] },
  { id: "triad", code: "a[i] = b[i] + s*c[i]", how: "", lines: [["r", "b"], ["r", "c"], ["f", "a"], ["w", "a"]] },
  { id: "triad-nt", code: "a[i] = b[i] + s*c[i]", how: "streaming", lines: [["r", "b"], ["r", "c"], ["w", "a"]] },
];

/** GB/s as STREAM counts, one core's share: [median, lowest, highest]. */
export function asked(id: string, cores: number): [number, number, number] {
  const [mid, low, high] = (dram as unknown as Record<string, [number, number, number]>)[`${id}/${cores}`];
  return [mid / cores, low / cores, high / cores];
}

const lines = (k: Kernel, count: readonly Kind[]): number => k.lines.filter(([kind]) => count.includes(kind)).length;

export interface Bar { parts: Record<Kind, number>; rate: number; low: number; high: number }

export function bar(k: Kernel, count: readonly Kind[], cores: number): Bar {
  const perLine = lines(k, ["r", "w"]);
  const [mid, low, high] = asked(k.id, cores).map((v) => v / perLine);
  const n = lines(k, count);
  const parts = { r: 0, f: 0, w: 0 };
  for (const kind of count) parts[kind] = mid * lines(k, [kind]);
  return { parts, rate: mid * n, low: low * n, high: high * n };
}

/** Bars count as level when the longest is at most a fifth longer than the shortest. */
export const LEVEL = 1.2;

/** The most bars that are level with each other, as kernel numbers. */
export function level(rates: number[]): number[] {
  let best: number[] = [];
  let tightest = Infinity;
  for (const low of rates) {
    if (low <= 0) continue;
    const group = rates.flatMap((r, i) => (r >= low && r <= low * LEVEL ? [i] : []));
    const spread = Math.max(...group.map((i) => rates[i])) / low;
    if (group.length > best.length || (group.length === best.length && spread < tightest)) [best, tightest] = [group, spread];
  }
  return best.length > 1 ? best : [];
}
