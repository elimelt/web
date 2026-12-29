// Sixty marks stand for 100,000 values. data.json holds the marks, spaced by
// position and by value, and the questions the slider can ask.

import data from "./data.json" with { type: "json" };

export { data };
export type Ruler = "position" | "value";
export const MARKS = data.bars.length;

export interface Answer {
  mark: number;
  value: number;
  /** Relative to the true value. */
  inValue: number;
  /** As a share of all the values; 0 if the answer ties with the true one. */
  inPosition: number;
}

/** Where a value sits on the axis, 0 to 1. */
export const at = (v: number): number => Math.log(v / data.low) / Math.log(data.high / data.low);

/** The mark that stands for the value v at rank q (q values are at or below it). */
export function markFor(ruler: Ruler, v: number, q: number): number {
  const i = ruler === "position" ? (q * MARKS) / data.n : at(v) * MARKS;
  return Math.min(MARKS, Math.max(1, Math.ceil(i - 1e-9))) - 1;
}

export function answer(ruler: Ruler, [v, q]: number[]): Answer {
  const mark = markFor(ruler, v, q);
  const [value, below, upto] = data[ruler][mark];
  const off = q < below ? below - q : q > upto ? upto - q : 0;
  return { mark, value, inValue: value / v - 1, inPosition: off / data.n };
}

/** The question nearest to a place on the axis. */
export function askAt(x: number): number {
  let best = 0;
  data.asks.forEach(([v], i) => {
    if (Math.abs(at(v) - x) < Math.abs(at(data.asks[best][0]) - x)) best = i;
  });
  return best;
}

/** The question for a percentile such as 99.5. */
export const askFor = (p: number): number => {
  const i = data.asks.findIndex(([, q]) => q >= p * 1000 - 0.5);
  return i < 0 ? data.asks.length - 1 : i;
};
