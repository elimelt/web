// The order of sending: which flow's next packet to send, ten times.
import { ABC } from "../link/cases.ts";
import { flowsOf, fluid, type Packet } from "../link/model.ts";

export const FLOWS = flowsOf(ABC);
export const FLUID = fluid(ABC);
export const TOTAL = ABC.reduce((s, p) => s + p.size, 0);

/** One packet from each queue in turn: Nagle's order. */
export const TURNS = "ABCABCABCC";

export const left = (picks: string, flow: string): Packet[] => ABC.filter((p) => p.flow === flow && p.k > [...picks].filter((x) => x === flow).length);

/** Keeps the picks that name a packet still queued. */
export function legal(picks: string): string {
  let out = "";
  for (const f of picks.toUpperCase()) if (FLOWS.includes(f) && left(out, f).length) out += f;
  return out;
}

/** Once a single queue is left there is nothing to choose. */
export function settle(picks: string): string {
  const waiting = FLOWS.filter((f) => left(picks, f).length);
  return waiting.length === 1 ? picks + waiting[0].repeat(left(picks, waiting[0]).length) : picks;
}

export interface Result {
  out: (number | undefined)[];
  late: Packet[];
  /** Still queued, and late whatever is sent next. */
  doomed: Packet[];
}

export function send(picks: string): Result {
  const out: (number | undefined)[] = ABC.map(() => undefined);
  const next: Record<string, number> = {};
  let t = 0;
  for (const f of picks) {
    next[f] = (next[f] ?? 0) + 1;
    const p = ABC.find((q) => q.flow === f && q.k === next[f])!;
    t += p.size;
    out[p.id] = t;
  }
  const late = ABC.filter((p) => (out[p.id] ?? 0) > FLUID.finish[p.id]);
  const doomed = FLOWS.flatMap((f) => {
    let soonest = t;
    return left(picks, f).filter((p) => (soonest += p.size) > FLUID.finish[p.id]);
  });
  return { out, late, doomed };
}
