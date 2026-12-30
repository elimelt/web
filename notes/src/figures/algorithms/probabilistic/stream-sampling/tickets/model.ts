// The page-view records, one random number each, and the sample that a plain
// ticket u or a weighted ticket u/w keeps of them. Only the number of views of
// a record matters here, so weights.json holds how many records have how many.

import weights from "./weights.json" with { type: "json" };

export type Ticket = "plain" | "weighted";

/** Views of every record, lightest first. */
export const W: Float64Array = Float64Array.from((weights as [number, number][]).flatMap(([w, times]) => Array<number>(times).fill(w)));
export const N = W.length;
export const VIEWS = W.reduce((a, b) => a + b, 0);

/** Mulberry32, giving numbers in (0, 1]. */
export function generator(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) + 1) / 2 ** 32;
  };
}

export interface Draw {
  u: Float64Array;
  /** Record numbers by ticket, lowest first, for each kind of ticket. */
  order: Record<Ticket, Uint32Array>;
}

export function draw(seed: number): Draw {
  const next = generator(seed);
  const u = Float64Array.from(W, () => next());
  const byTicket = (ticket: Float64Array) => Uint32Array.from(ticket.keys()).sort((a, b) => ticket[a] - ticket[b]);
  return { u, order: { plain: byTicket(u), weighted: byTicket(u.map((x, i) => x / W[i])) } };
}

export const ticketOf = (d: Draw, kind: Ticket, i: number): number => (kind === "plain" ? d.u[i] : d.u[i] / W[i]);

/** Chance that a record of w views gets a ticket below t. */
export const chance = (kind: Ticket, w: number, t: number): number => Math.min(1, kind === "plain" ? t : w * t);

export interface Sample {
  kept: Uint32Array;
  /** The ticket after the last one kept. */
  t: number;
  /** How many of the kept records had no way to miss. */
  certain: number;
  estimate: number;
}

export function sample(d: Draw, kind: Ticket, k: number): Sample {
  const kept = d.order[kind].subarray(0, k);
  const t = ticketOf(d, kind, d.order[kind][k]);
  let certain = 0;
  let estimate = 0;
  for (const i of kept) {
    if (chance(kind, W[i], t) === 1) certain++;
    estimate += kind === "plain" ? (W[i] * N) / k : Math.max(W[i], 1 / t);
  }
  return { kept, t, certain, estimate };
}

/** How many records have a ticket below t. */
export function below(d: Draw, kind: Ticket, t: number): number {
  const order = d.order[kind];
  let lo = 0;
  let hi = N;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ticketOf(d, kind, order[mid]) < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
