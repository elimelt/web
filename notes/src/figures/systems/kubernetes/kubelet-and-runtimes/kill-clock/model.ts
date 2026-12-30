// A kubelet reduced to its clock: it looks at the node every PERIOD ms and
// knows nothing in between. recorded.json holds what a real one logged.

import recorded from "./recorded.json" with { type: "json" };

/** 1 s of timer plus the few ms that a look takes, fitted to 328 log lines. */
export const PERIOD: number = recorded.period;
/** ms from a container's exit to ContainerDied in the kubelet's log, 120 pods. */
export const NOTICED: number[] = recorded.noticed;
/** When the kubelet logged a ContainerDied, ms since the first one. */
export const SIGHTINGS: number[] = recorded.sightings;

/** ms from t to the next look, when some look fell at `phase`. */
export function wait(t: number, phase: number): number {
  const since = (((t - phase) % PERIOD) + PERIOD) % PERIOD;
  return PERIOD - since;
}

export const END = 1050; // the axis, in ms
const BIN = 25;

export interface Dot { x: number; level: number }

/** Dots for a list of waits: x in % of the axis, stacked where they meet. */
export function dots(waits: number[]): Dot[] {
  const height = new Map<number, number>();
  return waits.map((w) => {
    const bin = Math.floor(Math.min(w, END - 1) / BIN);
    const level = height.get(bin) ?? 0;
    height.set(bin, level + 1);
    return { x: (((bin + 0.5) * BIN) / END) * 100, level };
  });
}

export const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
