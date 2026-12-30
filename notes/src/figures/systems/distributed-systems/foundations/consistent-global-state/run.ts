// The recorded run that two figures draw, and what a cut of it holds. The data
// is a window of a real run (figure_trace.py): three processes send each other
// money over TCP. A cut is one number per process: how many of its events in
// the window lie inside. Everything before the window is inside every cut.

import trace from "../../../../../../content/systems/distributed-systems/foundations/consistent-global-state-experiments/figure-trace.json" with { type: "json" };

export type Cut = number[];
/** The k-th event (from 1) of process p. */
export type End = [number, number];
export interface Message { amount: number; src: number; dst: number; from: End | null; to: End }
export interface Ev { p: number; k: number; msg: number; kind: "send" | "recv"; t: number }

export const TOTAL = trace.total;
export const BASE = trace.base;
export const MESSAGES = trace.messages as Message[];
export const RECORDED = trace.cuts;
export const RECORDED_MARKERS = trace.markers;
export const NAMES = ["P1", "P2", "P3"];
export const SIZES = trace.events.map((e) => e.length);

/**
 * A process logs a send just after it hands the bytes over, and once the
 * receiver logged first (the transfer of 18). That send is moved to just
 * before its receipt; nothing else is changed.
 */
export const EVENTS: Ev[][] = trace.events.map((es, p) =>
  es.map((e, i) => {
    const m = MESSAGES[e.msg];
    const got = e.kind === "send" ? trace.events[m.to[0]][m.to[1] - 1].t : Infinity;
    return { p, k: i + 1, msg: e.msg, kind: e.kind as Ev["kind"], t: Math.min(e.t, got - 1) };
  }),
);
/** All events in the order they happened. */
export const ORDER: Ev[] = EVENTS.flat().sort((a, b) => a.t - b.t);

export const inside = (end: End | null, cut: Cut): boolean => end === null || end[1] <= cut[end[0]];

export interface State {
  balances: number[];
  /** Sent inside the cut, received outside it. */
  flight: number[];
  /** Received inside the cut, sent outside it. */
  orphans: number[];
  total: number;
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
export const amount = (ids: number[]): number => sum(ids.map((i) => MESSAGES[i].amount));

export function stateAt(cut: Cut): State {
  const balances = cut.map((k, p) => BASE[p] + sum(EVENTS[p].slice(0, k).map((e) => (e.kind === "recv" ? 1 : -1) * MESSAGES[e.msg].amount)));
  const flight: number[] = [];
  const orphans: number[] = [];
  MESSAGES.forEach((m, i) => {
    const sent = inside(m.from, cut);
    const got = inside(m.to, cut);
    if (sent && !got) flight.push(i);
    if (got && !sent) orphans.push(i);
  });
  return { balances, flight, orphans, total: sum(balances) + amount(flight) };
}

/**
 * The place of every event, 0 to 23, as it happened or with the cut pulled
 * straight: what lies inside comes first, each side in its own old order.
 */
export function places(cut: Cut, straight: boolean): number[][] {
  const order = straight ? [...ORDER.filter((e) => e.k <= cut[e.p]), ...ORDER.filter((e) => e.k > cut[e.p])] : ORDER;
  const at = SIZES.map((n) => new Array<number>(n));
  order.forEach((e, i) => (at[e.p][e.k - 1] = i));
  return at;
}

/** Whether the run, in the order it happened, ever stood at this cut. */
export function happened(cut: Cut): boolean {
  const n = sum(cut);
  return ORDER.slice(0, n).every((e) => e.k <= cut[e.p]);
}
