// Raft membership changes as quorum systems. Three configurations of up to
// six servers: C0, committed; C1, appended by the leader of term 1, L1, which
// then goes offline; C2, appended by the leader of term 2, L2, whose log does
// not hold C1. Which pairs can be in force at once depends on the change
// method, and for each such pair the model searches, by brute force over
// subsets, for majorities that do not meet and for a run of the Raft election
// rules that uses them:
//
//   parent and child (C0 and C1, C0 and C2): the child has reached some
//   servers and not others, so one leader can be elected under each in the
//   same term;
//
//   siblings (C1 and C2): the Zhang and Amos run that Ongaro reported in 2015.
//   L1 wins term 3 under C1 with voters that hold no term 2 entry, and
//   overwrites C2, which L2 committed under C2 in term 2. With the 2015 fix,
//   L2 first commits an entry of term 2 on a majority of C0, and those servers
//   refuse to vote for L1 too.
//
// With joint consensus each new configuration is first appended as the joint
// configuration C0,1 or C0,2, whose quorums are a majority of both.
//
// Masks: bit i is server S(i+1). Nothing here touches the DOM.

export const SERVERS = 6;
export type Mask = number;
export type Mode = "single" | "fixed" | "joint";

export const MODES: { id: Mode; label: string }[] = [
  { id: "single", label: "One server at a time" },
  { id: "fixed", label: "One at a time, 2015 fix" },
  { id: "joint", label: "Joint consensus" },
];

export interface Setup {
  c0: Mask;
  c1: Mask;
  c2: Mask;
  mode: Mode;
}

/** Ongaro's raft-dev counterexample: C0 = {S1..S4}, D = C0 + S5, E = C0 - S1. */
export const RAFT_DEV: Setup = { c0: 0b001111, c1: 0b011111, c2: 0b001110, mode: "single" };

/** A configuration as voting sees it: a plain one, or the joint one of two. */
export interface Config {
  name: string;
  parts: Mask[];
}

export const members = (c: Config): Mask => c.parts.reduce((a, b) => a | b, 0);
export const popcount = (x: number): number => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};
export const servers = (m: Mask): number[] => [...Array(SERVERS).keys()].filter((i) => m & (1 << i));
export const name = (m: Mask): string => `{${servers(m).map((i) => `S${i + 1}`).join(", ")}}`;

/** q is a quorum of c: a majority of every part (and only members' votes count). */
export function isQuorum(q: Mask, c: Config): boolean {
  if (!c.parts.length || c.parts.some((p) => p === 0)) return false;
  if ((q & members(c)) !== q) return false;
  return c.parts.every((p) => 2 * popcount(q & p) > popcount(p));
}

// Smallest quorums first, and among equal sizes higher-numbered servers first,
// so that the witness for the raft-dev configurations is the one in Ongaro's
// report (S1 wins term 3 with S4 and S5; S2 commits with S3).
const ALL = Array.from({ length: 1 << SERVERS }, (_, i) => i).sort((a, b) => popcount(a) - popcount(b) || b - a);
export const quorums = (c: Config): Mask[] => ALL.filter((q) => isQuorum(q, c));

export interface TwoLeaders {
  kind: "two-leaders";
  /** The configuration in force before and the one appended. */
  older: Config;
  newer: Config;
  /** The leader that appended `newer` and sent it to the servers in `holders`. */
  appender: number;
  holders: Mask;
  /** A quorum of `newer` that elects `a`, and one of `older` that elects `b`, in the same term. */
  qNew: Mask;
  a: number;
  qOld: Mask;
  b: number;
}

export interface Overwrite {
  kind: "overwrite";
  x: Config;
  y: Config;
  l1: number;
  l2: number;
  /** Term 2: L2's voters under C0 (with the fix, they also store its no-op). */
  v2: Mask;
  /** Term 2: the quorum of C2 that commits C2. */
  my: Mask;
  /** Term 3: L1's voters under C1. */
  mx: Mask;
}

export type Witness = TwoLeaders | Overwrite;

export interface PairResult {
  x: Config;
  y: Config;
  relation: "parent" | "siblings";
  /** Two quorums, one of each, that do not meet, if any. */
  disjoint: [Mask, Mask] | null;
  witness: Witness | null;
}

/** Leader choices are tried in server order, so the witness is the first in that order. */
function twoLeaders(older: Config, newer: Config, appenders: Mask): TwoLeaders | null {
  for (const qOld of quorums(older)) {
    for (const qNew of quorums(newer)) {
      if (qOld & qNew) continue;
      // The appender holds the new configuration, so it cannot vote under the old one.
      const appender = servers(appenders & ~qOld)[0];
      if (appender === undefined) continue;
      return { kind: "two-leaders", older, newer, appender, holders: qNew | (1 << appender), qNew, a: servers(qNew)[0], qOld, b: servers(qOld)[0] };
    }
  }
  return null;
}

function overwrite(c0: Config, x: Config, y: Config, fixed: boolean): Overwrite | null {
  const q0 = quorums(c0);
  const qx = quorums(x);
  const qy = quorums(y);
  for (const l1 of servers(members(c0) & members(x))) {
    for (const l2 of servers(members(c0) & members(y))) {
      if (l1 === l2) continue;
      for (const mx of qx) {
        if (!(mx & (1 << l1)) || mx & (1 << l2)) continue;
        // L2's term 2 voters: a quorum of C0 with L2, without L1 (offline);
        // with the fix they store L2's no-op, so none of them may vote for L1.
        const v2 = q0.find((v) => v & (1 << l2) && !(v & (1 << l1)) && (!fixed || !(v & mx)));
        if (v2 === undefined) continue;
        const my = qy.find((q) => q & (1 << l2) && !(q & mx));
        if (my === undefined) continue;
        return { kind: "overwrite", x, y, l1, l2, v2, my, mx };
      }
    }
  }
  return null;
}

function disjointPair(x: Config, y: Config): [Mask, Mask] | null {
  for (const a of quorums(x)) for (const b of quorums(y)) if (!(a & b)) return [a, b];
  return null;
}

/** Servers by which a configuration differs from another. */
export const diff = (a: Mask, b: Mask): number => popcount(a ^ b);

export interface Analysis {
  setup: Setup;
  configs: { c0: Config; c1: Config; c2: Config; j1?: Config; j2?: Config };
  /** For the one-at-a-time methods: configurations that change more than one server. */
  ruleBroken: ("c1" | "c2")[];
  /** Empty configurations make the rest meaningless. */
  empty: ("c0" | "c1" | "c2")[];
  pairs: PairResult[];
  safe: boolean;
}

export function analyze(setup: Setup): Analysis {
  const c0: Config = { name: "C0", parts: [setup.c0] };
  const c1: Config = { name: "C1", parts: [setup.c1] };
  const c2: Config = { name: "C2", parts: [setup.c2] };
  const empty = (["c0", "c1", "c2"] as const).filter((k) => setup[k] === 0);
  const configs: Analysis["configs"] = { c0, c1, c2 };
  const pairs: PairResult[] = [];
  const parent = (older: Config, newer: Config, appenders: Mask) =>
    pairs.push({ x: older, y: newer, relation: "parent", disjoint: disjointPair(older, newer), witness: twoLeaders(older, newer, appenders) });
  if (!empty.length) {
    if (setup.mode === "joint") {
      const j1: Config = { name: "C0,1", parts: [setup.c0, setup.c1] };
      const j2: Config = { name: "C0,2", parts: [setup.c0, setup.c2] };
      configs.j1 = j1;
      configs.j2 = j2;
      parent(c0, j1, setup.c0);
      parent(j1, c1, setup.c0);
      parent(c0, j2, setup.c0);
      parent(j2, c2, setup.c0);
      pairs.push({ x: j1, y: j2, relation: "siblings", disjoint: disjointPair(j1, j2), witness: overwrite(c0, j1, j2, false) });
    } else {
      parent(c0, c1, setup.c0);
      parent(c0, c2, setup.c0);
      pairs.push({ x: c1, y: c2, relation: "siblings", disjoint: disjointPair(c1, c2), witness: overwrite(c0, c1, c2, setup.mode === "fixed") });
    }
  }
  const ruleBroken = setup.mode === "joint" ? [] : (["c1", "c2"] as const).filter((k) => diff(setup.c0, setup[k]) > 1);
  return { setup, configs, ruleBroken: [...ruleBroken], empty: [...empty], pairs, safe: !empty.length && pairs.every((p) => !p.witness) };
}
