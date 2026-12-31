// Results of check.py: for each statistic and cluster, its value, the ends of the percentile interval
// and a histogram of 10,000 resamples. The three histograms of a statistic share one scale.

import data from "../../../../../../content/math/probability/bootstrap-experiments/figure.json" with { type: "json" };

export interface Row { value: number; low: number; high: number; bins: number[] }
export interface Panel { from: number; to: number; rows: Row[] }
export type Statistic = "median" | "mean" | "p99" | "max";

export const PANELS = data as Record<Statistic, Panel>;
export const START: Statistic = "median";

/** Position on a panel's scale, from 0 to 100. */
export const at = (p: Panel, v: number): number => ((v - p.from) / (p.to - p.from)) * 100;

/** Round numbers on the scale, at most six. */
export function ticks(p: Panel): number[] {
  const step = [0.05, 0.1, 0.2, 0.5, 1].find((s) => (p.to - p.from) / s <= 6)!;
  const found: number[] = [];
  for (let i = Math.ceil(p.from / step); i * step <= p.to; i++) found.push(Number((i * step).toFixed(2)));
  return found;
}

/** Whether a bin overlaps the interval. */
export const inside = (p: Panel, r: Row, bin: number): boolean => {
  const width = (p.to - p.from) / r.bins.length;
  return p.from + (bin + 1) * width > r.low && p.from + bin * width < r.high;
};
