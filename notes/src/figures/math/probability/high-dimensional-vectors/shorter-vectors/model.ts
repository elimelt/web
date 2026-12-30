// Recorded by high-dimensional-vectors-experiments/sections.py: the distances from five
// sections of this site to all the others, with every word and with k projected numbers.

import data from "./data.json" with { type: "json" };

export interface Near {
  /** Title of the note, heading of the section ("" for the opening). */
  name: string[];
  before: number;
  after: number[];
  /** Place among the others by distance after, 1 for the nearest. */
  rank: number[];
}

export interface Query {
  name: string[];
  /** Other sections per bin of distance. */
  before: number[];
  after: number[][];
  near: Near[];
}

export const DATA: { sections: number; words: number; ks: number[]; low: number; bin: number; queries: Query[] } = data;
export const BINS = DATA.queries[0].before.length;
/** A distance as a percentage of the drawing's width. */
export const place = (distance: number): number => ((distance - DATA.low) / (DATA.bin * BINS)) * 100;
