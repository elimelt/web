// Paxos with five phrases that can be changed, and a run replayed under them.
// Three acceptors, proposals 1 to 3, values x and y. A run is a list of steps:
//   a12  acceptor A1 answers the prepare request of proposal 2
//   i2y  proposal 2 is issued with value y
//   c12  acceptor A1 accepts proposal 2
// Messages can be late, lost or doubled, so each step may come at any time
// after what it depends on, or never. No DOM here.

export const A = 3;
export const N = 3;

export interface Rules {
  /** Answers to wait for before issuing: 0 to 3. */
  wait: number;
  /** Which value a proposal carries, given the reports. */
  value: "any" | "some" | "highest";
  /** What an acceptor refuses from then on. */
  refuse: "nothing" | "answered" | "both";
  /** Which of its acceptances an acceptor reports. */
  report: "highest" | "last";
  /** Acceptances that choose a proposal. */
  need: number;
}
export const PAXOS: Rules = { wait: 2, value: "highest", refuse: "answered", report: "highest", need: 2 };

/** With nobody asked there is nothing to report, so the other phrases about answers change nothing. */
export const keyOf = (r: Rules): string => (r.wait ? [r.wait, r.value, r.refuse, r.report, r.need] : [0, "any", "nothing", "highest", r.need]).join(" ");

export type Value = "x" | "y";
export interface Acceptor {
  /** accepted[n]: whether it accepted proposal n. */
  accepted: boolean[];
  last: number;
  /** answers[n]: the proposal it reported when it answered for n, 0 for none, -1 if it hasn't answered. */
  answers: number[];
}
export interface State {
  /** issued[n]: the value of proposal n, "" while it isn't issued. */
  issued: (Value | "")[];
  acc: Acceptor[];
}
export const start = (): State => ({
  issued: ["", "", "", ""],
  acc: Array.from({ length: A }, () => ({ accepted: [false, false, false, false], last: 0, answers: [-1, -1, -1, -1] })),
});


export const highest = (p: Acceptor): number => Math.max(0, p.accepted.lastIndexOf(true));
const promised = (p: Acceptor): number => Math.max(0, ...[1, 2, 3].filter((n) => p.answers[n] >= 0));

/** The sets of `wait` acceptors whose answers let proposal n carry v. */
export function grounds(s: State, r: Rules, n: number, v: Value): number[][] {
  const out: number[][] = [];
  for (let mask = 0; mask < 1 << A; mask++) {
    const set = [0, 1, 2].filter((a) => (mask >> a) & 1);
    if (set.length !== r.wait || set.some((a) => s.acc[a].answers[n] < 0)) continue;
    const reports = set.map((a) => s.acc[a].answers[n]).filter((m) => m > 0);
    if (!reports.length || r.value === "any" || (r.value === "some" ? reports.some((m) => s.issued[m] === v) : s.issued[Math.max(...reports)] === v)) out.push(set);
  }
  return out;
}

/** The state after a step, or null if the rules don't allow it. */
export function step(s: State, r: Rules, move: string): State | null {
  const t = (): State => ({ issued: [...s.issued], acc: s.acc.map((p) => ({ accepted: [...p.accepted], last: p.last, answers: [...p.answers] })) });
  if (move[0] === "i") {
    const n = Number(move[1]);
    if (s.issued[n] || !grounds(s, r, n, move[2] as Value).length) return null;
    const u = t();
    u.issued[n] = move[2] as Value;
    return u;
  }
  const a = Number(move[1]) - 1;
  const n = Number(move[2]);
  const p = s.acc[a];
  const floor = r.refuse === "both" ? Math.max(promised(p), highest(p)) : promised(p);
  if (move[0] === "a") {
    if (!r.wait || n <= floor) return null;
    const u = t();
    u.acc[a].answers[n] = r.report === "highest" ? highest(p) : p.last;
    return u;
  }
  if (!s.issued[n] || p.accepted[n] || (r.refuse !== "nothing" && n < floor)) return null;
  const u = t();
  u.acc[a].accepted[n] = true;
  u.acc[a].last = n;
  return u;
}

/** The proposals accepted by enough acceptors, with those acceptors. */
export function chosen(s: State, need: number): { n: number; v: Value; by: number[] }[] {
  return [1, 2, 3].map((n) => ({ n, v: s.issued[n] as Value, by: [0, 1, 2].filter((a) => s.acc[a].accepted[n]) })).filter((c) => c.by.length >= need);
}
export const twoValues = (s: State, need: number): boolean => new Set(chosen(s, need).map((c) => c.v)).size > 1;

export function replay(run: string[], r: Rules): State[] {
  const states = [start()];
  for (const move of run) {
    const next = step(states[states.length - 1], r, move);
    if (!next) throw new Error(`${move} isn't allowed in ${run.join(" ")} under ${keyOf(r)}`);
    states.push(next);
  }
  return states;
}

export interface Column {
  kind: "a" | "i" | "c";
  n: number;
  /** The steps of the run in this column. */
  from: number;
  to: number;
  who: number[];
}
/** Steps of one kind about one proposal, side by side, are drawn as one column. */
export function columns(run: string[]): Column[] {
  const out: Column[] = [];
  run.forEach((m, i) => {
    const kind = m[0] as Column["kind"];
    const n = Number(kind === "i" ? m[1] : m[2]);
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind && prev.n === n) {
      prev.to = i;
      prev.who.push(Number(m[1]) - 1);
    } else out.push({ kind, n, from: i, to: i, who: kind === "i" ? [] : [Number(m[1]) - 1] });
  });
  return out;
}

export type Why =
  | { kind: "unasked" }
  | { kind: "missed"; asked: number[]; by: number[] }
  | { kind: "late"; who: number[] }
  | { kind: "last"; a: number; told: number }
  | { kind: "ignored"; a: number; told: number }
  | { kind: "lower"; a: number; told: number; other: number; low: number };

/**
 * Why a run chose two values, following the proof: (m, v) is chosen by the
 * acceptors `by`, n is the first later proposal with another value, and either
 * nobody who answered for n is among them, or one is and its answer was given
 * too early, left out what matters, or was not followed.
 */
export function explain(run: string[], r: Rules): { m: number; v: Value; n: number; w: Value; why: Why } {
  const states = replay(run, r);
  const end = states[states.length - 1];
  const first = chosen(end, r.need)[0];
  const n = [1, 2, 3].find((k) => k > first.n && end.issued[k] && end.issued[k] !== first.v)!;
  const w = end.issued[n] as Value;
  const base = { m: first.n, v: first.v, n, w };
  if (!r.wait) return { ...base, why: { kind: "unasked" } };
  const set = grounds(states[run.indexOf(`i${n}${w}`)], r, n, w)[0];
  const both = set.filter((a) => first.by.includes(a));
  if (!both.length) return { ...base, why: { kind: "missed", asked: set, by: first.by } };
  const at = (a: number): State => states[run.indexOf(`a${a + 1}${n}`)];
  const early = both.filter((a) => !at(a).acc[a].accepted[first.n]);
  if (early.length) return { ...base, why: { kind: "late", who: early } };
  const a = both[0];
  const told = end.acc[a].answers[n];
  if (end.issued[told] !== first.v) return { ...base, why: { kind: "last", a, told } };
  const other = set.find((b) => end.issued[end.acc[b].answers[n]] === w);
  if (r.value === "some" && other !== undefined) return { ...base, why: { kind: "lower", a, told, other, low: end.acc[other].answers[n] } };
  return { ...base, why: { kind: "ignored", a, told } };
}
