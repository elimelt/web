// A search over airline routes, level by level. In each level one of two sides
// reads neighbor lists: the airports just reached, or those not reached yet.
// The counts are recorded by who_asks.py.

import data from "./data.json" with { type: "json" };

export type Side = "reached" | "unreached";
export type Start = keyof typeof data;
export const STARTS = Object.keys(data) as Start[];
export const AIRPORTS = 3397;

export interface Level {
  /** Airports at this distance, and the entries in all their lists. */
  reached: number;
  reads: number;
  /** Airports not reached yet, the entries in all their lists, and what they read of them. */
  unreached: number;
  most: number;
  finds: number;
}

export const city = (s: Start): string => data[s].city;

export const levels = (s: Start): Level[] => data[s].rows.map(([reached, unreached, most, reads, finds]) => ({ reached, reads, unreached, most, finds }));

export const cost = (ls: Level[], sides: Side[]): number => ls.reduce((sum, l, i) => sum + (sides[i] === "reached" ? l.reads : l.finds), 0);

export const all = (ls: Level[], side: Side): Side[] => ls.map(() => side);

export const best = (ls: Level[]): Side[] => ls.map((l) => (l.reads <= l.finds ? "reached" : "unreached"));

/** The others read only where even all their lists are the shorter reading. */
export const cautious = (ls: Level[]): Side[] => ls.map((l) => (l.reads > l.most ? "unreached" : "reached"));

/** Beamer, Asanović and Patterson (2012), Fig. 7. */
export function published(ls: Level[], alpha = 14, beta = 24): Side[] {
  let side: Side = "reached", before = 0;
  return ls.map((l) => {
    const growing = l.reached > before;
    before = l.reached;
    if (side === "reached" && growing && l.reads > l.most / alpha) side = "unreached";
    else if (side === "unreached" && !growing && l.reached < AIRPORTS / beta) side = "reached";
    return side;
  });
}
