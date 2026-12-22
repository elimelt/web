// Stride scheduling with a changing set of clients, quantum by quantum, under
// three rules on the same events:
//
// - "global": Waldspurger and Weihl's dynamic stride scheduling (Waldspurger
//   1995, section 3.2). A global pass advances by L / (total runnable tickets)
//   every quantum. A client that joins starts at global_pass + remain, where a
//   new client's remain is one stride; a client that sleeps records
//   remain = pass - global_pass and resumes from global_pass + remain.
// - "naive": a new client starts its pass from zero (first pass one stride,
//   the convention of the note), and a sleeper keeps its old pass on waking.
// - "lottery": one ticket drawn uniformly from the runnable clients each
//   quantum, from a seeded generator.
//
// A client's error after k quanta is the quanta it received minus its fluid
// share: the sum, over the quanta in which it was runnable, of its tickets
// divided by the runnable tickets in that quantum.

import { mulberry32 } from "../../shared/random";

export interface Client {
  name: string;
  tickets: number;
}

export const CLIENTS: Client[] = [
  { name: "A", tickets: 3 },
  { name: "B", tickets: 2 },
  { name: "C", tickets: 1 },
  { name: "D", tickets: 4 },
];

/** Quanta simulated. */
export const K = 100;
/** Stride constant: divisible by every ticket total up to 12, so passes stay integers. */
export const L = 27720;

export type Rule = "global" | "naive" | "lottery";
export const RULES: Rule[] = ["global", "naive", "lottery"];

/**
 * Each client's toggle points: sorted quanta at which it flips between absent
 * (or asleep) and runnable. It is absent before its first toggle; its first
 * "on" is a join, and every later "on" is a wake.
 */
export type Toggles = number[][];

/** True when client i is runnable during quantum q. */
export function runnable(toggles: Toggles, i: number, q: number): boolean {
  let on = false;
  for (const t of toggles[i]) {
    if (t > q) break;
    on = !on;
  }
  return on;
}

export interface Run {
  /** ran[q] = index of the client that ran in quantum q, or -1 if none was runnable. */
  ran: number[];
  /** err[i][k] = error of client i after k quanta, k = 0..K. */
  err: number[][];
  /** Largest |error| of each client over the run. */
  worst: number[];
}

export function simulate(toggles: Toggles, rule: Rule, seed = 1, clients: Client[] = CLIENTS, k = K): Run {
  const n = clients.length;
  const stride = clients.map((c) => L / c.tickets);
  const pass = new Array(n).fill(0);
  const remain = stride.slice();
  const joined = new Array(n).fill(false);
  const on = new Array(n).fill(false);
  let globalPass = 0;
  const rand = mulberry32(seed);
  const got = new Array(n).fill(0);
  const ideal = new Array(n).fill(0);
  const err = clients.map(() => [0]);
  const ran: number[] = [];

  for (let q = 0; q < k; q++) {
    // Leaves and sleeps first, then joins and wakes, at the start of quantum q.
    for (let i = 0; i < n; i++) {
      const now = runnable(toggles, i, q);
      if (on[i] && !now) {
        on[i] = false;
        remain[i] = pass[i] - globalPass;
      }
    }
    for (let i = 0; i < n; i++) {
      const now = runnable(toggles, i, q);
      if (!on[i] && now) {
        on[i] = true;
        if (rule === "naive") {
          if (!joined[i]) pass[i] = 0;
        } else {
          pass[i] = globalPass + remain[i];
        }
        joined[i] = true;
      }
    }
    let total = 0;
    for (let i = 0; i < n; i++) if (on[i]) total += clients[i].tickets;
    let pick = -1;
    if (total > 0) {
      if (rule === "lottery") {
        let draw = Math.floor(rand() * total);
        for (let i = 0; i < n; i++) {
          if (!on[i]) continue;
          if (draw < clients[i].tickets) {
            pick = i;
            break;
          }
          draw -= clients[i].tickets;
        }
      } else {
        for (let i = 0; i < n; i++) if (on[i] && (pick < 0 || pass[i] < pass[pick])) pick = i;
        pass[pick] += stride[pick];
        globalPass += L / total;
      }
      got[pick] += 1;
      for (let i = 0; i < n; i++) if (on[i]) ideal[i] += clients[i].tickets / total;
    }
    ran.push(pick);
    for (let i = 0; i < n; i++) err[i].push(got[i] - ideal[i]);
  }
  const worst = err.map((e) => Math.max(...e.map(Math.abs)));
  return { ran, err, worst };
}

/** Adds a toggle at quantum q for client i, or removes the one already there. */
export function toggle(toggles: Toggles, i: number, q: number): Toggles {
  const next = toggles.map((t) => t.slice());
  const at = next[i].indexOf(q);
  if (at >= 0) next[i].splice(at, 1);
  else {
    next[i].push(q);
    next[i].sort((a, b) => a - b);
  }
  return next;
}

/** The opening scenario: A and B from the start, C sleeps for a stretch, D joins late. */
export const START: Toggles = [[0], [0], [0, 20, 55], [40]];

/** Variance of a client's lottery error after k quanta: the sum of p(1 - p) over the quanta it was runnable. */
export function lotteryVariance(toggles: Toggles, i: number, k = K, clients: Client[] = CLIENTS): number {
  let v = 0;
  for (let q = 0; q < k; q++) {
    if (!runnable(toggles, i, q)) continue;
    let total = 0;
    for (let j = 0; j < clients.length; j++) if (runnable(toggles, j, q)) total += clients[j].tickets;
    const p = clients[i].tickets / total;
    v += p * (1 - p);
  }
  return v;
}
