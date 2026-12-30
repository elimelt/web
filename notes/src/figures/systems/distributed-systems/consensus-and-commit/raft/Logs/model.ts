// Five Raft logs and the moves that a reader can make on them. Each move is a
// whole exchange (an election, one follower brought up to date), carried out
// with the rules printed on the page. message-sim.ts replays the same moves
// message by message in the tests.

import { append, commit, grants } from "../../../../../../../content/systems/distributed-systems/consensus-and-commit/raft-experiments/rules.ts";
import type { Entry } from "../../../../../../../content/systems/distributed-systems/consensus-and-commit/raft-experiments/rules.ts";

export const N = 5;
export const MAJORITY = 3;
/** Columns drawn. The leader can't write past the last one. */
export const WIDTH = 6;

/** own: Raft, only entries of the leader's term are committed by counting. any: every entry is. */
export type Rule = "own" | "any";
export interface Server { log: Entry[]; term: number; up: boolean }
export interface State {
  servers: Server[];
  leader: number | null;
  /** How much of the leader's log each server is known to hold. */
  stored: number[];
  /** How far the present leader has committed. */
  committed: number;
  /** promised[i] is the term of the entry at index i + 1 that a leader has committed. */
  promised: number[];
  /** Indexes of promised entries that a later leader lacked. */
  lost: number[];
  rule: Rule;
  /** What each server said in the last election, and what happened, for the line of text. */
  votes: (Vote | null)[];
  last: Last;
}
export type Vote = "self" | "yes" | "term" | "length";
export type Last =
  | { type: "start" }
  | { type: "crash" | "restart"; server: number; led: boolean }
  | { type: "elect"; server: number; term: number; won: boolean; count: number }
  | { type: "deposed"; server: number; by: number; term: number }
  | { type: "write"; server: number; index: number }
  | { type: "copy"; server: number; replaced: number; gained: number; done: number[] };
export type Move =
  | { type: "crash" | "restart" | "elect" | "copy"; server: number }
  | { type: "write" };

const last = (log: Entry[]) => log.at(-1)?.term ?? 0;

export function start(logs: number[][], leader: number, term: number, promised: number, rule: Rule): State {
  const servers = logs.map((l) => ({ log: l.map((t) => ({ term: t })), term, up: true }));
  const own = servers[leader].log;
  return {
    servers,
    leader,
    stored: servers.map((s) => shared(s.log, own)),
    committed: promised,
    promised: own.slice(0, promised).map((e) => e.term),
    lost: [],
    rule,
    votes: servers.map(() => null),
    last: { type: "start" },
  };
}

/** Length of the common prefix. */
export function shared(a: Entry[], b: Entry[]): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n].term === b[n].term) n++;
  return n;
}

/** What voter would answer candidate, if it were asked now. */
export function answer(s: State, voter: number, candidate: number): Vote {
  if (voter === candidate) return "self";
  const mine = s.servers[voter].log;
  const theirs = s.servers[candidate].log;
  if (grants(mine, theirs)) return "yes";
  return last(mine) > last(theirs) ? "term" : "length";
}

/** The servers that would win an election in which all five vote. */
export function winners(s: State): number[] {
  return s.servers.map((_, i) => i).filter((c) => s.servers.filter((_, v) => grants(s.servers[v].log, s.servers[c].log)).length >= MAJORITY);
}

export function allowed(s: State, m: Move): boolean {
  if (m.type === "write") return s.leader !== null && s.servers[s.leader].log.length < WIDTH;
  const { up } = s.servers[m.server];
  if (m.type === "restart") return !up;
  if (!up) return false;
  if (m.type === "crash") return true;
  if (m.type === "elect") return s.leader === null;
  return s.leader !== null && s.leader !== m.server && s.stored[m.server] < s.servers[s.leader].log.length;
}

export function step(prev: State, m: Move): State {
  if (!allowed(prev, m)) return prev;
  const s: State = { ...prev, servers: prev.servers.map((x) => ({ ...x })), votes: prev.votes.map(() => null) };
  if (m.type === "crash") {
    s.last = { type: "crash", server: m.server, led: s.leader === m.server };
    s.servers[m.server].up = false;
    if (s.leader === m.server) s.leader = null;
    return s;
  }
  if (m.type === "restart") {
    s.last = { type: "restart", server: m.server, led: false };
    s.servers[m.server].up = true;
    return s;
  }
  if (m.type === "elect") return elect(s, m.server);

  const leader = s.leader!;
  const own = s.servers[leader];
  if (m.type === "write") {
    own.log = [...own.log, { term: own.term }];
    s.stored = s.stored.with(leader, own.log.length);
    s.last = { type: "write", server: leader, index: own.log.length };
  } else {
    const to = s.servers[m.server];
    if (to.term > own.term) {
      // It asked for votes that nobody heard and came back. Its newer term deposes the leader.
      own.term = to.term;
      s.leader = null;
      s.last = { type: "deposed", server: leader, by: m.server, term: to.term };
      return s;
    }
    const before = to.log;
    // Go back until the follower finds the leader's entry in its own log.
    let prevIndex = own.log.length;
    let next: Entry[] | null = null;
    while (!(next = append(to.log, prevIndex, own.log[prevIndex - 1]?.term ?? 0, own.log.slice(prevIndex)))) prevIndex--;
    to.log = next;
    to.term = own.term;
    s.stored = s.stored.with(m.server, own.log.length);
    const kept = shared(before, next);
    s.last = { type: "copy", server: m.server, replaced: before.length - kept, gained: next.length - kept, done: [] };
  }
  const n = s.rule === "own" ? commit(own.log, own.term, s.stored, s.committed) : Math.max(s.committed, s.stored.toSorted((a, b) => b - a)[MAJORITY - 1]);
  s.committed = n;
  if (s.last.type === "copy") for (let i = s.promised.length; i < n; i++) s.last.done.push(i + 1);
  // An index committed twice keeps its first entry; the loss is recorded already.
  s.promised = [...s.promised, ...own.log.slice(s.promised.length, n).map((e) => e.term)];
  return s;
}

function elect(s: State, candidate: number): State {
  // The candidate retries until its term is higher than any it hears of.
  const term = Math.max(...s.servers.filter((x) => x.up).map((x) => x.term)) + 1;
  let count = 0;
  s.votes = s.servers.map((x, v) => {
    if (!x.up) return null;
    x.term = term;
    const a = answer(s, v, candidate);
    if (a === "self" || a === "yes") count++;
    return a;
  });
  const won = count >= MAJORITY;
  s.last = { type: "elect", server: candidate, term, won, count };
  if (!won) return s;
  s.leader = candidate;
  const own = s.servers[candidate].log;
  s.stored = s.servers.map((_, i) => (i === candidate ? own.length : 0));
  // It knows of no commit yet; everything it lacks of what was promised is lost.
  s.committed = 0;
  s.lost = [...new Set([...s.lost, ...s.promised.flatMap((t, i) => (own[i]?.term === t ? [] : [i + 1]))])];
  return s;
}
