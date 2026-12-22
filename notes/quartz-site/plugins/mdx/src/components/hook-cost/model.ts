// Arithmetic for the per-event cost figure. A row's added cost is its median
// time per event minus the median of its baseline row (the same operation
// with nothing attached), and the CPU share at a rate of r events per second
// (the figure uses r = 100,000) is r times the added cost, as a fraction of
// one CPU-second. The share
// assumes the added cost per event stays the same at that rate, which holds
// only while the CPU is not saturated. No DOM access.

import { ROWS, type Row, type Summary } from "./data";

export type Size = "16" | "128";
export const GROUPS = ["syscall", "other", "output", "user"] as const;
export type Group = (typeof GROUPS)[number];

export const summaryOf = (row: Row, size: Size): Summary => (row.ns ?? row.by_size![size]);

export const byId = (id: string): Row => {
  const r = ROWS.find((x) => x.id === id);
  if (!r) throw new Error(`no row ${id}`);
  return r;
};

/** Added nanoseconds per event over the row's baseline, or null for a baseline row. */
export function added(row: Row, size: Size): number | null {
  if (!row.base) return null;
  return summaryOf(row, size)[0] - summaryOf(byId(row.base), size)[0];
}

/** Fraction of one CPU spent on the added cost at `rate` events per second. */
export const cpuShare = (addedNs: number, rate: number): number => (addedNs * rate) / 1e9;

/** The event rate the figure prices: 100,000 events per second. */
export const RATE = 1e5;

/** Events per second at which the added cost alone would fill one CPU. */
export const saturation = (addedNs: number): number => 1e9 / addedNs;

/** Position on the chart's logarithmic axis, 0 to 1. */
export const LO = 0.3, HI = 40000;
export const pos = (ns: number): number => Math.min(1, Math.max(0, (Math.log10(ns) - Math.log10(LO)) / (Math.log10(HI) - Math.log10(LO))));

export const rowsOf = (g: Group): Row[] => ROWS.filter((r) => r.group === g);
