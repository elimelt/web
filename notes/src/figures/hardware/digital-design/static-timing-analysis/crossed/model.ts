// The same circuit after its 8 ns route has been crossed out of the report,
// for one change: a rises and s falls some time later, with b at 1.

import { carriedBy, change, routes, type Edge, type Inputs, type Wire } from "../late/model.ts";

export const FROM: Inputs = { a: 0, b: 1, s: 1 };
export const TO: Inputs = { a: 1, b: 1, s: 0 };
export const FALSE_ROUTE = "a slow1 m1 slow2 y";
export const START = 3.5;
export const MOST = 4;

/** The report's latest time for y, over the routes that are left. */
export const report = (sLate: number, dropS: boolean): number =>
  Math.max(...routes(sLate).filter(({ via }) => via.join(" ") !== FALSE_ROUTE && !(dropS && via[0] === "s")).map((r) => r.sum));

export interface Outcome {
  edges: Record<Wire, Edge[]>;
  /** When y last moved, and the wires that brought it. */
  t: number;
  via: Wire[];
  says: number;
}
export function outcome(sLate: number, dropS: boolean): Outcome {
  const edges = change(FROM, TO, sLate);
  return { edges, t: edges.y.at(-1)!.t, via: carriedBy(edges), says: report(sLate, dropS) };
}
