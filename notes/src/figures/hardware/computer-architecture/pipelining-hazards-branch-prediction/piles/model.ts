// Every run of one gzip branch, sorted into piles by the outcomes of the h
// branches before it. data.json keeps the 138 piles of h = 12 (made by
// branch-prediction-lab/piles.py from a recorded trace); shorter histories
// are sums of those, because a history of h is the end of a longer one.
import data from "./data.json" with { type: "json" };

export const RUNS = data.runs;
export const LONGEST = 12;
export const OPENING = 1;

export interface Pile {
  /** T and N, newest outcome first. */
  history: string;
  literal: number;
  match: number;
}

const LEAVES: Pile[] = (data.leaves as [string, number, number][])
  .map(([h, literal, match]) => ({ history: [...h].reverse().map((c) => (c === "1" ? "T" : "N")).join(""), literal, match }))
  .sort((a, b) => (a.history < b.history ? 1 : -1));

/** Piles for a history of h, ordered so that a longer history splits a pile where it stands. */
export function piles(h: number): Pile[] {
  const out: Pile[] = [];
  for (const leaf of LEAVES) {
    const history = leaf.history.slice(0, h);
    const last = out.at(-1);
    if (last?.history === history) {
      last.literal += leaf.literal;
      last.match += leaf.match;
    } else out.push({ ...leaf, history });
  }
  return out;
}

/** Runs guessed wrong when each pile gets its better guess, chosen afterwards. */
export const bestGuessWrong = (h: number): number => piles(h).reduce((n, p) => n + Math.min(p.literal, p.match), 0);

/** Runs guessed wrong by one 2-bit counter per pile, trained in order. Recorded. */
export const counterWrong = (h: number): number => data.counter[h];
