// Gale-Shapley deferred acceptance on a small instance, recorded one proposal
// at a time, plus a brute-force list of every stable matching so the figure
// can show where the run lands among them. No DOM here: render.ts and the
// tests use it.

import { mulberry32 } from "../../shared/random";

/** Which side proposes: the companies (left column) or the students (right column). */
export type Side = "C" | "S";

/**
 * comp[i] is company i's list of students, best first; stud[j] is student
 * j's list of companies, best first. Both sides have n members.
 */
export interface Prefs {
  comp: number[][];
  stud: number[][];
}

export type Outcome = "free" | "trade" | "reject";

export interface Step {
  /** The proposer (index on the proposing side) and the receiver it asks. */
  from: number;
  to: number;
  /** 1-based position of the receiver on the proposer's list. */
  choice: number;
  outcome: Outcome;
  /** The proposer the receiver held before this proposal, or -1. */
  before: number;
  /** holder[r] after this step: the proposer receiver r holds, or -1. */
  holder: number[];
}

export interface Run {
  side: Side;
  steps: Step[];
  /** match[i] for proposer i at the end (index on the receiving side). */
  match: number[];
}

/** pos[a][b]: 0-based position of b on a's list. */
export function positions(lists: number[][]): number[][] {
  return lists.map((list) => {
    const pos = new Array<number>(list.length);
    list.forEach((b, k) => (pos[b] = k));
    return pos;
  });
}

/**
 * Deferred acceptance with the given side proposing. The free proposer with
 * the lowest index moves next; the matching it ends with does not depend on
 * that choice, only the order of the steps does.
 */
export function run(prefs: Prefs, side: Side): Run {
  const prop = side === "C" ? prefs.comp : prefs.stud;
  const recvPos = positions(side === "C" ? prefs.stud : prefs.comp);
  const n = prop.length;
  const next = new Array<number>(n).fill(0);
  const holder = new Array<number>(n).fill(-1);
  const free = new Set<number>(Array.from({ length: n }, (_, i) => i));
  const steps: Step[] = [];
  while (free.size > 0) {
    const i = Math.min(...free);
    const j = prop[i][next[i]];
    next[i] += 1;
    const h = holder[j];
    let outcome: Outcome;
    if (h < 0) {
      holder[j] = i;
      free.delete(i);
      outcome = "free";
    } else if (recvPos[j][i] < recvPos[j][h]) {
      holder[j] = i;
      free.delete(i);
      free.add(h);
      outcome = "trade";
    } else {
      outcome = "reject";
    }
    steps.push({ from: i, to: j, choice: next[i], outcome, before: h, holder: holder.slice() });
  }
  const match = new Array<number>(n);
  holder.forEach((i, j) => (match[i] = j));
  return { side, steps, match };
}

/** Company i's student in a matching given as companies' partners, and its inverse. */
export function invert(match: number[]): number[] {
  const inv = new Array<number>(match.length);
  match.forEach((j, i) => (inv[j] = i));
  return inv;
}

/** The companies' partners in a run's result, whichever side proposed. */
export function companyPartners(r: Run): number[] {
  return r.side === "C" ? r.match.slice() : invert(r.match);
}

/** A blocking pair (company, student) of a perfect matching, or null if it is stable. */
export function blockingPair(prefs: Prefs, compMatch: number[]): [number, number] | null {
  const cp = positions(prefs.comp);
  const sp = positions(prefs.stud);
  const studMatch = invert(compMatch);
  const n = compMatch.length;
  for (let c = 0; c < n; c++) {
    for (let s = 0; s < n; s++) {
      if (cp[c][s] < cp[c][compMatch[c]] && sp[s][c] < sp[s][studMatch[s]]) return [c, s];
    }
  }
  return null;
}

function permutations(n: number): number[][] {
  if (n === 0) return [[]];
  const out: number[][] = [];
  for (const rest of permutations(n - 1)) {
    for (let k = 0; k <= rest.length; k++) out.push([...rest.slice(0, k), n - 1, ...rest.slice(k)]);
  }
  return out;
}

export interface Stable {
  /** Company i's partner. */
  match: number[];
  /** Sum over companies (students) of the 1-based rank of their partner. */
  compRank: number;
  studRank: number;
}

/** Every stable matching, by checking all n! perfect matchings; sorted best-for-companies first. */
export function allStable(prefs: Prefs): Stable[] {
  const n = prefs.comp.length;
  const cp = positions(prefs.comp);
  const sp = positions(prefs.stud);
  const out: Stable[] = [];
  for (const m of permutations(n)) {
    if (blockingPair(prefs, m)) continue;
    let compRank = 0;
    let studRank = 0;
    m.forEach((s, c) => {
      compRank += cp[c][s] + 1;
      studRank += sp[s][c] + 1;
    });
    out.push({ match: m, compRank, studRank });
  }
  return out.sort((a, b) => a.compRank - b.compRank || a.match.join().localeCompare(b.match.join()));
}

/** Moves entry k of a list one place up (towards the front). */
export function promote(list: number[], k: number): number[] {
  if (k <= 0 || k >= list.length) return list.slice();
  const out = list.slice();
  [out[k - 1], out[k]] = [out[k], out[k - 1]];
  return out;
}

export function shuffled(n: number, rand: () => number): number[] {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [a[i], a[k]] = [a[k], a[i]];
  }
  return a;
}

export function randomPrefs(n: number, seed: number): Prefs {
  const rand = mulberry32(seed);
  return {
    comp: Array.from({ length: n }, () => shuffled(n, rand)),
    stud: Array.from({ length: n }, () => shuffled(n, rand)),
  };
}

export interface Preset {
  id: string;
  side: Side;
  prefs: Prefs;
}

const cyc = (n: number, shift: number) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, k) => (i + shift + k) % n));

export const PRESETS: Record<string, Omit<Preset, "id">> = {
  // a run with a free acceptance, a trade-up and plain rejections
  intro: {
    side: "C",
    prefs: {
      comp: [
        [0, 1, 3, 2],
        [1, 2, 0, 3],
        [0, 2, 3, 1],
        [1, 2, 0, 3],
      ],
      stud: [
        [3, 2, 0, 1],
        [2, 0, 1, 3],
        [0, 2, 3, 1],
        [3, 1, 2, 0],
      ],
    },
  },
  // cyclic lists: four stable matchings, from best for the companies to best for the students
  latin: { side: "C", prefs: { comp: cyc(4, 0), stud: cyc(4, 1) } },
  // student 1 gains by reordering its list when the companies propose
  lie: {
    side: "C",
    prefs: {
      comp: [
        [0, 1, 2],
        [0, 1, 2],
        [1, 0, 2],
      ],
      stud: [
        [2, 0, 1],
        [0, 2, 1],
        [0, 1, 2],
      ],
    },
  },
};

export function preset(id = "intro"): Preset {
  const key = id in PRESETS ? id : "intro";
  const p = PRESETS[key];
  return { id: key, side: p.side, prefs: { comp: p.prefs.comp.map((l) => l.slice()), stud: p.prefs.stud.map((l) => l.slice()) } };
}
