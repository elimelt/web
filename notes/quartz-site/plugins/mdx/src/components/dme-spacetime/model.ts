// Ricart-Agrawala and Lamport mutual exclusion on three processes, as a
// discrete-event simulation with fixed per-link delays. The rules mirror the
// implementation that ran as real processes over TCP in the note's
// experiments (mutual-exclusion-experiments/dme_bench.py); the tests replay
// the same scenarios through that Python code and compare the traces.
//
// Everything here is free of the DOM, and every function returns a new state.

export type Algo = "ra" | "lamport";
export type Kind = "req" | "reply" | "ack" | "rel";
export const N = 3;
export const NAMES = ["P1", "P2", "P3"];

export interface Msg {
  id: number;
  from: number;
  to: number;
  kind: Kind;
  ts: number;
  sendT: number;
  recvT: number;
  delivered: boolean;
  /** RA: set when the receiver deferred its reply to this request. */
  deferred: boolean;
}

export interface Proc {
  clock: number;
  state: "idle" | "wanted" | "held";
  myTs: number | null;
  replies: number;
  deferred: number[];
  /** Lamport: outstanding request timestamp of each process, or null. */
  queue: (number | null)[];
  /** Lamport: largest timestamp received from each process. */
  last: number[];
}

export interface Ev {
  t: number;
  seq: number;
  type: "request" | "deliver" | "exit";
  p: number;
  msg?: number;
}

export interface Interval {
  p: number;
  t0: number;
  t1: number | null;
  ts: number;
}

export interface Sim {
  algo: Algo;
  t: number;
  seq: number;
  procs: Proc[];
  msgs: Msg[];
  pending: Ev[];
  cs: Interval[];
  requests: { p: number; t: number }[];
  delay: number[][];
  hold: number;
  note: string;
  steps: number;
  /** The message delivered by the latest step, if any. */
  lastMsg: number | null;
  /** Time axis length: the preset's run to quiescence, extended as needed. */
  span: number;
}

export interface Scenario {
  delay: number[][];
  hold: number;
  requests: { p: number; t: number }[];
}

/** Per-link delays (row = sender), all different so arrows do not overlap. */
export const DELAYS = [
  [0, 2.0, 3.1],
  [2.4, 0, 1.6],
  [2.7, 2.2, 0],
];

export const PRESETS: Record<string, Scenario> = {
  // P2 asks before P1's request reaches it; both stamp their requests 1,
  // and the tie is broken by process number.
  tie: { delay: DELAYS, hold: 1.5, requests: [{ p: 0, t: 0 }, { p: 1, t: 0.5 }] },
  // P3 asks while P1 is inside the critical section.
  queue: { delay: DELAYS, hold: 2, requests: [{ p: 0, t: 0 }, { p: 1, t: 0.4 }, { p: 2, t: 3.4 }] },
  // One request with no contention.
  lone: { delay: DELAYS, hold: 1.5, requests: [{ p: 0, t: 0 }] },
};

export function startPreset(v: unknown): string {
  return typeof v === "string" && v in PRESETS ? v : "tie";
}

export function startAlgo(v: unknown): Algo {
  return v === "lamport" ? "lamport" : "ra";
}

const name = (p: number) => NAMES[p];
const stamp = (ts: number, p: number) => `(${ts}, ${name(p)})`;
const before = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);

function clone(s: Sim): Sim {
  return {
    ...s,
    procs: s.procs.map((p) => ({ ...p, deferred: [...p.deferred], queue: [...p.queue], last: [...p.last] })),
    msgs: s.msgs.map((m) => ({ ...m })),
    pending: s.pending.map((e) => ({ ...e })),
    cs: s.cs.map((c) => ({ ...c })),
    requests: [...s.requests],
  };
}

function push(s: Sim, e: Omit<Ev, "seq">) {
  s.pending.push({ ...e, seq: s.seq++ });
  s.pending.sort((a, b) => a.t - b.t || a.seq - b.seq);
}

function send(s: Sim, from: number, to: number, kind: Kind, ts: number) {
  const m: Msg = { id: s.msgs.length, from, to, kind, ts, sendT: s.t, recvT: s.t + s.delay[from][to], delivered: false, deferred: false };
  s.msgs.push(m);
  push(s, { t: m.recvT, type: "deliver", p: to, msg: m.id });
}

const peers = (p: number) => [0, 1, 2].filter((q) => q !== p);

export function build(algo: Algo, sc: Scenario): Sim {
  const s: Sim = {
    algo,
    t: 0,
    seq: 0,
    procs: [0, 1, 2].map(() => ({ clock: 0, state: "idle", myTs: null, replies: 0, deferred: [], queue: [null, null, null], last: [0, 0, 0] })),
    msgs: [],
    pending: [],
    cs: [],
    requests: [],
    delay: sc.delay,
    hold: sc.hold,
    note: "",
    steps: 0,
    lastMsg: null,
    span: 0,
  };
  for (const r of sc.requests) push(s, { t: r.t, type: "request", p: r.p });
  s.note = "Nothing has happened yet. Press Next to process the first event.";
  const all = runAll(s);
  s.span = endTime(all[all.length - 1]);
  return s;
}

/** Lamport's two conditions for process p. */
export function lamportReady(pr: Proc, p: number): { head: boolean; later: number } {
  if (pr.myTs === null || pr.state !== "wanted") return { head: false, later: 0 };
  const mine: [number, number] = [pr.myTs, p];
  let head = true;
  pr.queue.forEach((ts, q) => {
    if (q !== p && ts !== null && before([ts, q], mine)) head = false;
  });
  const later = peers(p).filter((q) => pr.last[q] > pr.myTs!).length;
  return { head, later };
}

function enter(s: Sim, p: number) {
  const pr = s.procs[p];
  pr.state = "held";
  s.cs.push({ p, t0: s.t, t1: null, ts: pr.myTs! });
  push(s, { t: s.t + s.hold, type: "exit", p });
}

function lamportCheck(s: Sim, p: number): boolean {
  const pr = s.procs[p];
  const { head, later } = lamportReady(pr, p);
  if (pr.state === "wanted" && head && later === N - 1) {
    enter(s, p);
    return true;
  }
  return false;
}

function doRequest(s: Sim, p: number): string {
  const pr = s.procs[p];
  s.requests.push({ p, t: s.t });
  pr.clock += 1;
  pr.myTs = pr.clock;
  pr.state = "wanted";
  pr.replies = 0;
  if (s.algo === "lamport") pr.queue[p] = pr.myTs;
  for (const q of peers(p)) send(s, p, q, "req", pr.myTs);
  return `${name(p)} requests the lock with timestamp ${stamp(pr.myTs, p)} and sends a request to ${peers(p).map(name).join(" and ")}.`;
}

function doExit(s: Sim, p: number): string {
  const pr = s.procs[p];
  const iv = s.cs.find((c) => c.p === p && c.t1 === null);
  if (iv) iv.t1 = s.t;
  pr.state = "idle";
  if (s.algo === "ra") {
    const d = pr.deferred;
    pr.deferred = [];
    for (const q of d) {
      pr.clock += 1;
      send(s, p, q, "reply", pr.clock);
    }
    pr.myTs = null;
    return d.length
      ? `${name(p)} leaves the critical section and sends the ${d.length === 1 ? "reply" : "replies"} it deferred to ${d.map(name).join(" and ")}.`
      : `${name(p)} leaves the critical section. It deferred no replies, so it sends nothing.`;
  }
  pr.queue[p] = null;
  pr.myTs = null;
  pr.clock += 1;
  for (const q of peers(p)) send(s, p, q, "rel", pr.clock);
  return `${name(p)} leaves the critical section, removes its request from its own queue and sends a release to ${peers(p).map(name).join(" and ")}.`;
}

function doDeliver(s: Sim, m: Msg): string {
  m.delivered = true;
  const p = m.to;
  const pr = s.procs[p];
  pr.clock = Math.max(pr.clock, m.ts) + 1;
  const from = name(m.from);
  if (s.algo === "ra") {
    if (m.kind === "req") {
      const req = stamp(m.ts, m.from);
      if (pr.state === "held") {
        m.deferred = true;
        pr.deferred.push(m.from);
        return `${name(p)} receives ${from}'s request ${req}. ${name(p)} holds the lock, so it defers its reply.`;
      }
      if (pr.state === "wanted" && before([pr.myTs!, p], [m.ts, m.from])) {
        m.deferred = true;
        pr.deferred.push(m.from);
        return `${name(p)} receives ${from}'s request ${req}. Its own request ${stamp(pr.myTs!, p)} comes first, so it defers its reply.`;
      }
      pr.clock += 1;
      send(s, p, m.from, "reply", pr.clock);
      return pr.state === "wanted"
        ? `${name(p)} receives ${from}'s request ${req}. That request comes before its own ${stamp(pr.myTs!, p)}, so ${name(p)} replies at once.`
        : `${name(p)} receives ${from}'s request ${req}. It is not asking for the lock, so it replies at once.`;
    }
    pr.replies += 1;
    if (pr.state === "wanted" && pr.replies === N - 1) {
      enter(s, p);
      return `${name(p)} receives ${from}'s reply, the last of the ${N - 1} it needs, and enters the critical section.`;
    }
    return `${name(p)} receives ${from}'s reply: ${pr.replies} of ${N - 1}.`;
  }
  pr.last[m.from] = Math.max(pr.last[m.from], m.ts);
  let text: string;
  if (m.kind === "req") {
    pr.queue[m.from] = m.ts;
    pr.clock += 1;
    send(s, p, m.from, "ack", pr.clock);
    text = `${name(p)} receives ${from}'s request ${stamp(m.ts, m.from)}, adds it to its queue and acknowledges it.`;
  } else if (m.kind === "rel") {
    pr.queue[m.from] = null;
    text = `${name(p)} receives ${from}'s release (timestamp ${m.ts}) and removes ${from}'s request from its queue.`;
  } else {
    text = `${name(p)} receives ${from}'s acknowledgment (timestamp ${m.ts}).`;
  }
  if (lamportCheck(s, p)) {
    text += ` Its request ${stamp(pr.myTs!, p)} heads its queue and it has a later message from both other processes, so it enters the critical section.`;
  } else if (pr.state === "wanted") {
    const { head, later } = lamportReady(pr, p);
    text += head
      ? ` Its request heads its queue; it has a later message from ${later} of ${N - 1} processes.`
      : ` An earlier request is ahead of its own in its queue.`;
  }
  return text;
}

/** Processes the earliest pending event; returns the same state if none is left. */
export function next(s0: Sim): Sim {
  if (!s0.pending.length) return s0;
  const s = clone(s0);
  const e = s.pending.shift()!;
  s.t = e.t;
  s.steps += 1;
  s.lastMsg = e.type === "deliver" ? e.msg! : null;
  if (e.type === "request") {
    s.note = s.procs[e.p].state === "idle" ? doRequest(s, e.p) : `${name(e.p)} is already waiting for or holding the lock.`;
  } else if (e.type === "exit") {
    s.note = doExit(s, e.p);
  } else {
    s.note = doDeliver(s, s.msgs[e.msg!]);
  }
  return s;
}

/** Adds a request by p at the current time, to be handled by the next step. */
export function addRequest(s0: Sim, p: number): Sim {
  if (!canRequest(s0, p)) return s0;
  const s = clone(s0);
  push(s, { t: s.t, type: "request", p });
  s.pending.sort((a, b) => a.t - b.t || a.seq - b.seq);
  return s;
}

export function canRequest(s: Sim, p: number): boolean {
  return s.procs[p].state === "idle" && !s.pending.some((e) => e.type === "request" && e.p === p);
}

export function describeNext(s: Sim): string | null {
  const e = s.pending[0];
  if (!e) return null;
  if (e.type === "request") return `Next: ${name(e.p)} asks for the lock at t = ${fmt(e.t)}.`;
  if (e.type === "exit") return `Next: ${name(e.p)} leaves the critical section at t = ${fmt(e.t)}.`;
  const m = s.msgs[e.msg!];
  return `Next: ${name(m.to)} receives ${name(m.from)}'s ${KIND_WORD[m.kind]} at t = ${fmt(e.t)}.`;
}

export const KIND_WORD: Record<Kind, string> = { req: "request", reply: "reply", ack: "acknowledgment", rel: "release" };

export const fmt = (t: number) => (Math.round(t * 10) / 10).toString();

export function counts(s: Sim) {
  const done = s.cs.filter((c) => c.t1 !== null).length;
  return { sent: s.msgs.length, entries: s.cs.length, done };
}

/** True if no two critical-section intervals overlap. */
export function exclusive(s: Sim): boolean {
  const iv = s.cs.map((c) => [c.t0, c.t1 ?? Infinity] as const).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < iv.length; i++) if (iv[i][0] < iv[i - 1][1]) return false;
  return true;
}

/** Runs to quiescence (or a step limit) and returns every state. */
export function runAll(s: Sim, limit = 500): Sim[] {
  const out = [s];
  while (out[out.length - 1].pending.length && out.length < limit) out.push(next(out[out.length - 1]));
  return out;
}

/** The trace compared with the Python reference: deliveries, entries and exits. */
export function trace(s: Sim): (string | number)[][] {
  const rows: (string | number)[][] = [];
  for (const m of s.msgs) rows.push(["msg", m.from, m.to, m.kind, m.ts, round(m.sendT), round(m.recvT)]);
  for (const c of s.cs) rows.push(["cs", c.p, c.ts, round(c.t0), round(c.t1 ?? -1)]);
  return rows;
}

/** The latest time anything in the state reaches: deliveries, exits, the clock. */
export function endTime(s: Sim): number {
  let t = s.t;
  for (const m of s.msgs) t = Math.max(t, m.recvT);
  for (const e of s.pending) t = Math.max(t, e.t);
  return t;
}

const round = (x: number) => Math.round(x * 1000) / 1000;
