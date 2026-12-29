// What the ledger shows: a table of weights, one review, and what a person
// called it.

import { add, corrections, loss, NINE, scores, softmax, type Table } from "../softmax.ts";

export const RATE = 0.1;
export const MOST = 3;

export interface State {
  W: Table;
  /** Good words, bad words. */
  words: [number, number];
  truth: number;
  steps: number;
  /** False while the reader is still guessing. */
  shown: boolean;
  /** The cells guessed, as "row,column". */
  picks: string[];
}

export const start = (shown = true): State => ({ W: NINE.map((w) => [...w]), words: [2, 1], truth: 2, steps: 0, shown, picks: [] });

export const features = (s: State): number[] => [...s.words, 1];

export function reading(s: State) {
  const x = features(s);
  const D = corrections(s.W, x, s.truth);
  const sc = scores(s.W, x);
  return { scores: sc, p: softmax(sc), D, sums: x.map((_, j) => D.reduce((t, d) => t + d[j], 0)), loss: loss(s.W, x, s.truth) };
}

export const step = (s: State): State => ({ ...s, W: add(s.W, corrections(s.W, features(s), s.truth), RATE), steps: s.steps + 1, shown: true });

const GOOD = ["great acting", "great score", "lovely photography"];
const BAD = ["awful ending", "dull plot", "clumsy editing"];

/** A review with that many good and bad words. */
export function review([good, bad]: [number, number]): string {
  const out: string[] = [];
  for (let i = 0; i < Math.max(good, bad); i++) out.push(...(i < good ? [GOOD[i]] : []), ...(i < bad ? [BAD[i]] : []));
  return out.join(", ") || "two hours long";
}

/** The two cells whose weights change most in the opening example. */
export const LARGEST = ["0,0", "2,0"];

/** The states that phrases in the text ask for. */
export function named(name: string): State {
  const s = start();
  if (name === "nobad") return { ...s, words: [2, 0] };
  if (name === "plus100") return { ...s, W: s.W.map((w) => [w[0], w[1], w[2] + 100]) };
  if (name === "relative") return { ...s, W: s.W.map((w) => w.map((v, j) => v - NINE[1][j])) };
  let t = s;
  for (let i = 0; i < Number(name); i++) t = step(t);
  return t;
}
