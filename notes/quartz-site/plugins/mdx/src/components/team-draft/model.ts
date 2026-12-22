// Team-draft interleaving (Radlinski, Kurup and Joachims 2008, as written in
// Chapelle, Joachims, Radlinski and Yue 2012, Algorithm 2), free of the DOM.
// Two rankers draft results in rounds: the team with fewer picks so far picks
// next, a coin decides when the teams are level, and each team takes its
// highest-ranked result not already in the merged list. A click is credited to
// the team that drafted the clicked result.

import { mulberry32 } from "../../shared/random";

export type Team = "A" | "B";

export interface Draft {
  list: number[];
  team: Team[];
  /** The coin's outcome before each pick where the teams were level: the team that picked first. */
  first: Array<{ at: number; team: Team }>;
}

/**
 * Merges rankings A and B into at most k results. coin() returns true when A
 * picks first in a round. Stops when either ranking has nothing left to add.
 */
export function teamDraft(A: number[], B: number[], coin: () => boolean, k = 10): Draft {
  const list: number[] = [];
  const team: Team[] = [];
  const first: Array<{ at: number; team: Team }> = [];
  const inList = new Set<number>();
  let nA = 0;
  let nB = 0;
  const nextOf = (R: number[]) => R.find((d) => !inList.has(d));
  while (list.length < k) {
    const a = nextOf(A);
    const b = nextOf(B);
    if (a === undefined || b === undefined) break;
    let pickA: boolean;
    if (nA < nB) pickA = true;
    else if (nB < nA) pickA = false;
    else {
      pickA = coin();
      first.push({ at: list.length, team: pickA ? "A" : "B" });
    }
    const d = pickA ? a : b;
    list.push(d);
    team.push(pickA ? "A" : "B");
    inList.add(d);
    if (pickA) nA++;
    else nB++;
  }
  return { list, team, first };
}

export const coinFrom = (seed: number): (() => boolean) => {
  const rand = mulberry32(seed);
  return () => rand() < 0.5;
};

export interface Credit {
  A: number;
  B: number;
  winner: Team | "tie";
}

/** Credits each clicked result in the merged list to the team that drafted it. */
export function credit(d: Draft, clicked: Set<number>): Credit {
  let A = 0;
  let B = 0;
  d.list.forEach((doc, i) => {
    if (!clicked.has(doc)) return;
    if (d.team[i] === "A") A++;
    else B++;
  });
  return { A, B, winner: A > B ? "A" : B > A ? "B" : "tie" };
}

export interface Tally {
  n: number;
  A: number;
  B: number;
  tie: number;
  /** Mean share of credited clicks that went to A, over impressions with at least one click. */
  shareA: number;
}

const emptyTally = (n: number): Tally => ({ n, A: 0, B: 0, tie: 0, shareA: NaN });

/**
 * The same clicked results, under n fresh draws of the coin: how often each
 * ranker is preferred. Draw i uses seed base + i.
 */
export function redrawTally(A: number[], B: number[], clicked: Set<number>, n: number, base: number, k = 10): Tally {
  const t = emptyTally(n);
  let share = 0;
  let counted = 0;
  for (let i = 0; i < n; i++) {
    const c = credit(teamDraft(A, B, coinFrom(base + i), k), clicked);
    t[c.winner === "tie" ? "tie" : c.winner]++;
    if (c.A + c.B > 0) {
      share += c.A / (c.A + c.B);
      counted++;
    }
  }
  t.shareA = counted ? share / counted : NaN;
  return t;
}

/**
 * Clicks that ignore the rankers: n impressions, each with fresh coins, where
 * every shown position is clicked independently with probability p.
 */
export function randomTally(A: number[], B: number[], n: number, p: number, seed: number, k = 10): Tally {
  const t = emptyTally(n);
  const rand = mulberry32(seed);
  let share = 0;
  let counted = 0;
  for (let i = 0; i < n; i++) {
    const d = teamDraft(A, B, () => rand() < 0.5, k);
    const clicked = new Set(d.list.filter(() => rand() < p));
    const c = credit(d, clicked);
    t[c.winner === "tie" ? "tie" : c.winner]++;
    if (c.A + c.B > 0) {
      share += c.A / (c.A + c.B);
      counted++;
    }
  }
  t.shareA = counted ? share / counted : NaN;
  return t;
}
