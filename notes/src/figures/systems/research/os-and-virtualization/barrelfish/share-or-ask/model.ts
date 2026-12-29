// The recorded costs of one update, and where two ways of making it cross.

import runs from "../../../../../../../content/systems/research/os-and-virtualization/barrelfish-experiments/summary.json" with { type: "json" };

export type Way = "share" | "call" | "post";
export interface Point {
  lines: number;
  mid: number;
  low: number;
  high: number;
}

export const CORES = [2, 3, 4];
export const MOST_LINES = 16;
/** The top of the cost axis, in cycles. It never changes. */
export const TOP = 3500;

export const curve = (way: string, cores: number): Point[] =>
  runs.filter((r) => r.way === way && r.cores === cores).sort((a, b) => a.lines - b.lines);

/** Cost at any number of lines, on the straight line between the measured sizes. */
export function at(points: Point[], lines: number): number {
  const i = Math.max(1, points.findIndex((p) => p.lines >= lines));
  const [a, b] = [points[i - 1], points[i]];
  return a.mid + ((b.mid - a.mid) * (lines - a.lines)) / (b.lines - a.lines);
}

/** The smallest measured size from which asking and waiting always beats sharing. */
export function asksWinFrom(cores: number): number | undefined {
  const share = curve("share", cores);
  const call = curve("call", cores);
  const last = share.findLastIndex((p, i) => p.mid <= call[i].mid);
  return share[last + 1]?.lines;
}

export const clamp = (v: number): number => Math.min(TOP, Math.max(0, Math.round(v / 50) * 50));
