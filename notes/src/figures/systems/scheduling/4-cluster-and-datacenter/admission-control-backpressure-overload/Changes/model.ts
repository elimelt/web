// The same spike with one thing changed beforehand, and whether the service recovers.
import { simulate, type Params } from "../sim.ts";
import { SPIKE } from "../Outage/model.ts";

export const SECONDS = 40;

export interface Change {
  id: string;
  name: string;
  how: string;
  params: Partial<Params>;
  /** The recorded runs of this change, in measured.json. */
  recorded?: "none-0" | "fixed-2" | "codel-2";
}

export const CHANGES: Change[] = [
  { id: "backoff", name: "Backoff", how: "Callers wait about 1 s before the first retry and 2 s before the second.", params: { backoff: [1, 2] } },
  { id: "queue", name: "Queue of 1,000", how: "Four requests run at once, 1,000 may wait, and the rest are refused.", params: { policy: "queue" } },
  { id: "notices", name: "Cancelling abandoned requests", how: "The server drops a request as soon as its caller gives up.", params: { notices: true } },
  { id: "budget", name: "Retry budget", how: "At most one retry for every ten new callers.", params: { budget: 0.1 } },
  { id: "limit", name: "Concurrency limit of 16", how: "The seventeenth request is refused, and its caller may retry.", params: { policy: "limit" }, recorded: "fixed-2" },
];

export const run = (c: Change) => simulate({ ...SPIKE, ...c.params, duration: SECONDS + 1 }).seconds.slice(0, SECONDS);

export interface Data {
  callers: number[];
  answered: Record<string, number[]>;
}

export function compute(): Data {
  const data: Data = { callers: [], answered: {} };
  for (const c of CHANGES) {
    const s = run(c);
    data.callers = s.map((x) => x.callers);
    data.answered[c.id] = s.map((x) => x.answered);
  }
  return data;
}

/** The first second after the spike from which at least 80% of callers are answered, or -1. */
export function back(data: Data, id: string): number {
  let at = -1;
  for (let i = SECONDS - 1; i >= 6 && data.answered[id][i] >= 0.8 * data.callers[i]; i--) at = i;
  return at;
}
