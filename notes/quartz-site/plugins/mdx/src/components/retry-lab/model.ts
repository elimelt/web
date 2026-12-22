// Retry lab model: one call made by a client that retransmits on timeout over
// a channel that drops each request with probability q and each reply with
// probability r, independently. The server either executes every request that
// arrives (at least once) or executes the first and answers later copies from
// a table of replies (at most once).
//
// Each send has three outcomes:
//   lost     the request is dropped                      prob q
//   orphan   the request executes, the reply is dropped  prob (1 - q) r
//   success  the request executes, the reply arrives     prob (1 - q)(1 - r)
// The client stops at the first success or after `sends` sends. The model
// assumes the timeout exceeds the round-trip time, so no reply arrives late.

export type Mode = "alo" | "amo";

export interface Params {
  q: number;
  r: number;
  sends: number;
  mode: Mode;
}

/** Number of execution bins shown: 0, 1, 2, 3 and "4 or more". */
export const BINS = 5;

export interface Dist {
  /** P(the server executed the call k times and the caller received a reply), k binned. */
  ok: number[];
  /** P(the server executed the call k times and the caller gave up), k binned. */
  fail: number[];
  /** P(caller receives a reply). */
  pOk: number;
  /** P(two or more executions). */
  pDup: number;
  /** P(caller gave up although the call executed at least once). */
  pFailExecuted: number;
  /** P(caller gave up and the call never executed). */
  pFailNone: number;
  /** Expected executions per call. */
  meanExec: number;
  /** Expected sends per call. */
  meanSends: number;
}

const bin = (k: number): number => Math.min(k, BINS - 1);

export function stepProbs(q: number, r: number): { lost: number; orphan: number; success: number } {
  return { lost: q, orphan: (1 - q) * r, success: (1 - q) * (1 - r) };
}

/**
 * Exact distribution of executions by dynamic programming over sends. Under
 * at most once every k >= 1 collapses to one execution, because later copies
 * are answered from the table and the outcome of each send is unchanged.
 */
export function distribution(p: Params): Dist {
  const { lost, orphan, success } = stepProbs(p.q, p.r);
  const n = Math.max(1, Math.floor(p.sends));
  // pending[k] = P(no success yet after i sends, k executions so far)
  let pending = new Array<number>(n + 1).fill(0);
  pending[0] = 1;
  const okK = new Array<number>(n + 1).fill(0);
  let meanSends = 0;
  for (let i = 0; i < n; i++) {
    const next = new Array<number>(n + 1).fill(0);
    for (let k = 0; k <= i; k++) {
      const m = pending[k];
      if (m === 0) continue;
      meanSends += m; // send number i + 1 happens
      okK[k + 1] += m * success;
      next[k] += m * lost;
      next[k + 1] += m * orphan;
    }
    pending = next;
  }
  const ok = new Array<number>(BINS).fill(0);
  const fail = new Array<number>(BINS).fill(0);
  const execs = (k: number): number => (p.mode === "amo" ? Math.min(k, 1) : k);
  let meanExec = 0;
  for (let k = 0; k <= n; k++) {
    ok[bin(execs(k))] += okK[k];
    fail[bin(execs(k))] += pending[k];
    meanExec += execs(k) * (okK[k] + pending[k]);
  }
  const pOk = ok.reduce((a, b) => a + b, 0);
  let pDup = 0;
  for (let b = 2; b < BINS; b++) pDup += ok[b] + fail[b];
  return {
    ok,
    fail,
    pOk,
    pDup,
    pFailExecuted: 1 - pOk - fail[0],
    pFailNone: fail[0],
    meanExec,
    meanSends,
  };
}

export type SendOutcome = "lost" | "orphan" | "success";

export interface Send {
  outcome: SendOutcome;
  /** True if this copy ran the procedure (false for a lost request or an at-most-once replay). */
  executed: boolean;
  /** True if an at-most-once server answered this copy from its table. */
  replayed: boolean;
}

export interface Trace {
  sends: Send[];
  ok: boolean;
  executions: number;
}

/** The trace of one call given the outcome of each send, stopping at the first success. */
export function traceOf(outcomes: SendOutcome[], mode: Mode): Trace {
  const sends: Send[] = [];
  let executions = 0;
  let delivered = 0;
  let ok = false;
  for (const outcome of outcomes) {
    let executed = false;
    let replayed = false;
    if (outcome !== "lost") {
      delivered++;
      if (mode === "alo" || delivered === 1) {
        executed = true;
        executions++;
      } else {
        replayed = true;
      }
    }
    sends.push({ outcome, executed, replayed });
    if (outcome === "success") {
      ok = true;
      break;
    }
  }
  return { sends, ok, executions };
}

/** One sampled call. `u` yields uniforms in [0, 1). */
export function sampleCall(p: Params, u: () => number): Trace {
  const { lost, orphan } = stepProbs(p.q, p.r);
  const outcomes: SendOutcome[] = [];
  for (let i = 0; i < Math.max(1, Math.floor(p.sends)); i++) {
    const x = u();
    const outcome: SendOutcome = x < lost ? "lost" : x < lost + orphan ? "orphan" : "success";
    outcomes.push(outcome);
    if (outcome === "success") break;
  }
  return traceOf(outcomes, p.mode);
}

/**
 * The network's choices for each of the client's sends: whether the request
 * is dropped, and whether the reply is dropped. The reader sets these on the
 * diagram; a reply exists only if its request arrived.
 */
export interface Drops {
  req: boolean[];
  rep: boolean[];
}

export function outcomesOf(d: Drops, sends: number): SendOutcome[] {
  const out: SendOutcome[] = [];
  for (let i = 0; i < sends; i++) {
    const o: SendOutcome = d.req[i] ? "lost" : d.rep[i] ? "orphan" : "success";
    out.push(o);
    if (o === "success") break;
  }
  return out;
}

/** Probability that independent losses (q for requests, r for replies) produce exactly this trace. */
export function traceProbability(t: Trace, q: number, r: number): number {
  const p = stepProbs(q, r);
  return t.sends.reduce((acc, s) => acc * p[s.outcome], 1);
}

/** Loss probabilities at which the measurement was taken. */
export const LOSS_STEPS = [0, 0.01, 0.05, 0.1, 0.2, 0.3, 0.5];
export const MEASURED_SENDS = 4;

/** The setting the figure's diagram and bars use: one of the measured ones. */
export const FIG_Q = 0.2;
export const FIG_R = 0.2;
