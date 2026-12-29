// Nine machines in a square, each asking its row and its column. A, B and C
// sit on the diagonal and ask at once, so six voters are asked by two of them.
// The plain vote is played here; what happens when votes can be taken back is
// looked up in 64 replays of the program that ran as real processes.

import data from "./arrivals.json" with { type: "json" };

export type Name = "A" | "B" | "C";
export const HOME: Record<Name, number> = { A: 0, B: 4, C: 8 };
export const NAMES = Object.keys(HOME) as Name[];
export const VOTERS = data.voters;
export const VOTES = 5;

const asks = (n: Name, v: number) => Math.floor(v / 3) === Math.floor(HOME[n] / 3) || v % 3 === HOME[n] % 3;
export const PAIRS = VOTERS.map((v) => NAMES.filter((n) => asks(n, v)));

/** Who reached each shared voter first, in the order of VOTERS. */
export type Arrivals = Name[];
/** Round in a circle: A before B, B before C, C before A. */
export const START: Arrivals = ["A", "C", "A", "B", "C", "B"];

export const second = (a: Arrivals, i: number): Name => PAIRS[i].find((n) => n !== a[i])!;
export const flip = (a: Arrivals, i: number): Arrivals => a.map((n, j) => (j === i ? second(a, i) : n));

export interface Outcome {
  /** Who wrote, in order. */
  wrote: Name[];
  /** Votes held by each that is still waiting, and whom it waits for. */
  stuck: { name: Name; votes: number; on: Name[] }[];
  messages: number;
  /** Voters whose vote was taken back. */
  back: number[];
}

/** Every voter gives its one vote to whoever asked first, and to the other once that one has written. */
export function plain(first: Arrivals): Outcome {
  const wrote: Name[] = [];
  const holder = (i: number) => (wrote.includes(first[i]) ? second(first, i) : first[i]);
  for (;;) {
    const next = NAMES.find((n) => !wrote.includes(n) && PAIRS.every((p, i) => !p.includes(n) || holder(i) === n));
    if (!next) break;
    wrote.push(next);
  }
  const stuck = NAMES.filter((n) => !wrote.includes(n)).map((name) => {
    const lost = PAIRS.map((p, i) => (p.includes(name) && holder(i) !== name ? holder(i) : null)).filter((x) => x !== null);
    return { name, votes: VOTES - lost.length, on: NAMES.filter((n) => lost.includes(n)) };
  });
  // Request, vote and release, to each of the four others on the list.
  return { wrote, stuck, messages: 3 * (VOTES - 1) * wrote.length, back: [] };
}

export function withTakingBack(first: Arrivals): Outcome {
  const r = data.rows.find((x) => x.first === first.join(""))!;
  return { wrote: r.full.split("") as Name[], stuck: [], messages: r.messages, back: r.back };
}

export const play = (first: Arrivals, takeBack: boolean): Outcome => (takeBack ? withTakingBack(first) : plain(first));
