// A breadth-first model checker for single-decree Paxos, with each of the
// rules that Paxos Made Simple derives switchable, so the figure can show
// which rule blocks which run that chooses two values.
//
// Configuration: proposers P1 and P2, acceptors A1..A3, ballots 1..3, values
// a and b. Messages stay in the network once sent, so any message can be
// received at any later time, more than once, or never: loss, duplication and
// reordering. A prepare request carries nothing but its number, so every
// prepare is treated as already sent; the drawn run shows each one just before
// it is first answered.
//
// The search goes level by level and stops after the first level that holds a
// state with two chosen values. The state count it reports (every state within
// that many steps, or every reachable state) does not depend on the order in
// which successors are generated, which is what lets the tests compare it with
// an independent Python checker.
//
// Nothing here touches the DOM.

export const ACCEPTORS = 3;
export const PROPOSERS = 2;
export const BALLOTS = 3;
export const VALUES = ["a", "b"] as const;

export type RuleId = "promise" | "p2c" | "highest" | "majority" | "unique";
export type Rules = Record<RuleId, boolean>;

export interface RuleInfo {
  id: RuleId;
  /** The paper's name for the rule. */
  name: string;
  /** What the rule says, in a few words. */
  text: string;
}

export const RULES: RuleInfo[] = [
  { id: "promise", name: "P1a", text: "An acceptor accepts no proposal numbered below a prepare it has answered." },
  { id: "p2c", name: "P2c", text: "A proposer adopts a value reported by its phase 1 majority." },
  { id: "highest", name: "P2c (b)", text: "It adopts the value of the highest-numbered report." },
  { id: "majority", name: "Majority", text: "Quorums are majorities: two of three acceptors." },
  { id: "unique", name: "Unique ballots", text: "Each ballot belongs to one proposer (P1: 1, 3; P2: 2)." },
];

export const ALL_ON: Rules = { promise: true, p2c: true, highest: true, majority: true, unique: true };

/** The proposer that owns ballot b when ballots are unique. */
export const owner = (b: number): number => (b - 1) % PROPOSERS;

/**
 * A state, as flat small integers so it packs into a short key.
 *  acc[3a..3a+2]  acceptor a's highest promised ballot (0: none), highest
 *                 accepted ballot (0: none) and its value (-1: none)
 *  prom[a*B+b-1]  acceptor a's promise for ballot b: -1 if none, else
 *                 vbal*3 + val + 1 for the acceptance it reported
 *  sent[p*B+b-1]  value proposer p sent in accept(b, v), -1 if none
 *  votes          bit a*B*2 + (b-1)*2 + v: acceptor a has accepted (b, v)
 */
export interface State {
  acc: number[];
  prom: number[];
  sent: number[];
  votes: number;
}

export type Action =
  | { kind: "1b"; a: number; b: number }
  | { kind: "2a"; p: number; b: number; v: number }
  | { kind: "2b"; a: number; b: number; v: number };

export const initial = (): State => ({
  acc: Array.from({ length: ACCEPTORS }, () => [0, 0, -1]).flat(),
  prom: new Array(ACCEPTORS * BALLOTS).fill(-1),
  sent: new Array(PROPOSERS * BALLOTS).fill(-1),
  votes: 0,
});

export const key = (s: State): string => String.fromCharCode(...s.acc.map((x) => x + 2), ...s.prom.map((x) => x + 2), ...s.sent.map((x) => x + 2)) + s.votes;

const voteBit = (a: number, b: number, v: number): number => 1 << (a * BALLOTS * 2 + (b - 1) * 2 + v);
export const quorumSize = (rules: Rules): number => (rules.majority ? 2 : 1);
const popcount = (x: number): number => {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
};

export interface Report {
  a: number;
  vbal: number;
  val: number;
}

/** What acceptor a reported in its promise for ballot b, or null if it has not promised b. */
export function report(s: State, a: number, b: number): Report | null {
  const x = s.prom[a * BALLOTS + b - 1];
  if (x < 0) return null;
  return { a, vbal: Math.floor(x / 3), val: (x % 3) - 1 };
}

/** The rules a phase 2a step with quorum mask q and value v obeys or breaks. */
export function valueCheck(s: State, b: number, q: number, v: number): { p2c: boolean; highest: boolean } {
  const reps: Report[] = [];
  for (let a = 0; a < ACCEPTORS; a++) if (q & (1 << a)) reps.push(report(s, a, b)!);
  const reported = reps.filter((r) => r.val >= 0);
  if (!reported.length) return { p2c: true, highest: true };
  const top = Math.max(...reported.map((r) => r.vbal));
  const highest = reported.some((r) => r.vbal === top && r.val === v);
  return { p2c: reported.some((r) => r.val === v), highest };
}

/** Promisers for ballot b, as a mask. */
const promisers = (s: State, b: number): number => {
  let m = 0;
  for (let a = 0; a < ACCEPTORS; a++) if (s.prom[a * BALLOTS + b - 1] >= 0) m |= 1 << a;
  return m;
};

const quorumOk = (s: State, b: number, q: number, v: number, rules: Rules): boolean => {
  if (popcount(q) < quorumSize(rules)) return false;
  if (!rules.p2c) return true;
  const c = valueCheck(s, b, q, v);
  return rules.highest ? c.highest : c.p2c;
};

export interface QuorumChoice {
  q: number;
  /** Rules of the full protocol that this step breaks. */
  broken: RuleId[];
}

/**
 * A phase 1 quorum that lets proposer p send accept(b, v) under `rules`,
 * preferring one that breaks the fewest rules of the full protocol, then the
 * smallest; null if there is none.
 */
export function chooseQuorum(s: State, p: number, b: number, v: number, rules: Rules): QuorumChoice | null {
  const have = promisers(s, b);
  let best: QuorumChoice | null = null;
  for (let q = 1; q < 1 << ACCEPTORS; q++) {
    if ((q & have) !== q || !quorumOk(s, b, q, v, rules)) continue;
    const c = valueCheck(s, b, q, v);
    const broken: RuleId[] = [];
    if (!c.p2c) broken.push("p2c");
    else if (!c.highest) broken.push("highest");
    if (popcount(q) < 2) broken.push("majority");
    if (p !== owner(b)) broken.push("unique");
    if (!best || broken.length < best.broken.length || (broken.length === best.broken.length && popcount(q) < popcount(best.q))) best = { q, broken };
  }
  return best;
}

/** Applies an action, or returns null if `rules` do not allow it in s. */
export function apply(s: State, act: Action, rules: Rules): State | null {
  if (act.kind === "1b") {
    const mb = s.acc[act.a * 3];
    if (act.b <= mb) return null;
    const acc = [...s.acc];
    acc[act.a * 3] = act.b;
    const prom = [...s.prom];
    prom[act.a * BALLOTS + act.b - 1] = s.acc[act.a * 3 + 1] * 3 + s.acc[act.a * 3 + 2] + 1;
    return { acc, prom, sent: s.sent, votes: s.votes };
  }
  if (act.kind === "2a") {
    if (rules.unique && act.p !== owner(act.b)) return null;
    const i = act.p * BALLOTS + act.b - 1;
    if (s.sent[i] >= 0) return null;
    if (!chooseQuorum(s, act.p, act.b, act.v, rules)) return null;
    const sent = [...s.sent];
    sent[i] = act.v;
    return { acc: s.acc, prom: s.prom, sent, votes: s.votes };
  }
  let wasSent = false;
  for (let p = 0; p < PROPOSERS; p++) if (s.sent[p * BALLOTS + act.b - 1] === act.v) wasSent = true;
  if (!wasSent) return null;
  const [mb, vb, vv] = s.acc.slice(act.a * 3, act.a * 3 + 3);
  if (rules.promise && act.b < mb) return null;
  const acc = [...s.acc];
  acc[act.a * 3] = Math.max(mb, act.b);
  if (act.b >= vb) {
    acc[act.a * 3 + 1] = act.b;
    acc[act.a * 3 + 2] = act.v;
  } else {
    acc[act.a * 3 + 1] = vb;
    acc[act.a * 3 + 2] = vv;
  }
  return { acc, prom: s.prom, sent: s.sent, votes: s.votes | voteBit(act.a, act.b, act.v) };
}

/** Every action, in the order the search tries them. */
export const ACTIONS: Action[] = (() => {
  const out: Action[] = [];
  for (let b = 1; b <= BALLOTS; b++) {
    for (let a = 0; a < ACCEPTORS; a++) out.push({ kind: "1b", a, b });
    for (let p = 0; p < PROPOSERS; p++) for (let v = 0; v < VALUES.length; v++) out.push({ kind: "2a", p, b, v });
    for (let a = 0; a < ACCEPTORS; a++) for (let v = 0; v < VALUES.length; v++) out.push({ kind: "2b", a, b, v });
  }
  return out;
})();

export interface Chosen {
  b: number;
  v: number;
  /** Acceptors that accepted (b, v), as a mask. */
  by: number;
}

/** Every proposal (b, v) accepted by a quorum. */
export function chosen(s: State, rules: Rules): Chosen[] {
  const out: Chosen[] = [];
  for (let b = 1; b <= BALLOTS; b++) {
    for (let v = 0; v < VALUES.length; v++) {
      let by = 0;
      for (let a = 0; a < ACCEPTORS; a++) if (s.votes & voteBit(a, b, v)) by |= 1 << a;
      if (popcount(by) >= quorumSize(rules)) out.push({ b, v, by });
    }
  }
  return out;
}

export const twoValues = (s: State, rules: Rules): boolean => new Set(chosen(s, rules).map((c) => c.v)).size > 1;
/** Two proposals with different numbers chosen: what Paxos allows, provided they carry one value. */
export const twoBallots = (s: State, rules: Rules): boolean => new Set(chosen(s, rules).map((c) => c.b)).size > 1;

export interface SearchResult {
  rules: Rules;
  /** States within `depth` steps of the start, or every reachable state if no violation. */
  states: number;
  /** Length of the shortest run that chooses two values, or null. */
  depth: number | null;
  /** That run, or with no violation the shortest run that chooses two proposals. */
  trace: Action[];
  violation: boolean;
  /** Length of the deepest level explored. */
  levels: number;
}

/**
 * The search as a generator: it yields the number of states seen so far every
 * `every` expansions, so the browser can keep the page responsive, and
 * returns the result.
 */
export function* searchSteps(rules: Rules, every = 4000): Generator<number, SearchResult> {
  const start = initial();
  const index = new Map<string, number>([[key(start), 0]]);
  const states: State[] = [start];
  const parent: number[] = [-1];
  const via: number[] = [-1];
  let level = [0];
  let depth = 0;
  let bad = -1;
  let witness = -1;
  let n = 0;
  for (;;) {
    for (const i of level) {
      if (twoValues(states[i], rules)) {
        bad = i;
        break;
      }
      if (witness < 0 && twoBallots(states[i], rules)) witness = i;
    }
    if (bad >= 0) break;
    const next: number[] = [];
    for (const i of level) {
      const s = states[i];
      for (let k = 0; k < ACTIONS.length; k++) {
        const t = apply(s, ACTIONS[k], rules);
        if (!t) continue;
        const kt = key(t);
        if (index.has(kt)) continue;
        index.set(kt, states.length);
        states.push(t);
        parent.push(i);
        via.push(k);
        next.push(states.length - 1);
      }
      if (++n % every === 0) yield states.length;
    }
    if (!next.length) break;
    level = next;
    depth += 1;
  }
  const end = bad >= 0 ? bad : witness;
  const trace: Action[] = [];
  for (let i = end; i > 0; i = parent[i]) trace.push(ACTIONS[via[i]]);
  trace.reverse();
  return { rules: { ...rules }, states: states.length, depth: bad >= 0 ? depth : null, trace, violation: bad >= 0, levels: depth };
}

export function search(rules: Rules): SearchResult {
  const it = searchSteps(rules, Infinity);
  for (;;) {
    const r = it.next();
    if (r.done) return r.value;
  }
}

/** One step of a run, replayed, with what the drawing needs. */
export interface Step {
  act: Action;
  before: State;
  after: State;
  /** 2a: the quorum whose promises it used. */
  quorum: number;
  /** Rules of the full protocol this step breaks. */
  broken: RuleId[];
  /** 2a: whether its value was fixed by a report (P2c case b). */
  forced: boolean;
  /** Proposals that became chosen at this step. */
  newlyChosen: Chosen[];
}

/** Replays a run under `rules`, throwing if a step is not allowed. */
export function replay(trace: Action[], rules: Rules): Step[] {
  let s = initial();
  const out: Step[] = [];
  for (const act of trace) {
    const t = apply(s, act, rules);
    if (!t) throw new Error(`step not allowed: ${JSON.stringify(act)}`);
    let quorum = 0;
    let broken: RuleId[] = [];
    let forced = false;
    if (act.kind === "2a") {
      const c = chooseQuorum(s, act.p, act.b, act.v, rules)!;
      quorum = c.q;
      broken = c.broken;
      for (let a = 0; a < ACCEPTORS; a++) if (quorum & (1 << a) && report(s, a, act.b)!.val >= 0) forced = true;
    } else if (act.kind === "2b" && act.b < s.acc[act.a * 3]) {
      broken = ["promise"];
    }
    const was = new Set(chosen(s, rules).map((c) => `${c.b}${c.v}`));
    const newlyChosen = chosen(t, rules).filter((c) => !was.has(`${c.b}${c.v}`));
    out.push({ act, before: s, after: t, quorum, broken, forced, newlyChosen });
    s = t;
  }
  return out;
}
