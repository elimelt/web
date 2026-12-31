// The requests that a lock's cache lines receive when the holder unlocks, in
// the order in which they are served. A line serves one request at a time, and
// a core that spins on a load asks again when its copy is invalidated.
// handover.py beside the note reaches the same counts from MESI states.

export const LOCKS = ["tas", "ttas", "ticket", "mcs"] as const;
export type Lock = (typeof LOCKS)[number];
export const MAX = 8;

/** U is the holder's unlocking store, r a load and x an atomic exchange. Core 0 holds the lock, core 1 gets it next. */
export interface Request { kind: "U" | "r" | "x"; core: number }
export interface Handover {
  requests: Request[];
  /** Requests served when the next owner is in, this one included. */
  entered: number;
  /** All requests of the handover, or null if they don't stop. */
  total: number | null;
}

const cores = (from: number, to: number): number[] => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

export function handover(lock: Lock, waiters: number): Handover {
  const all = cores(1, waiters);
  const ask = (kind: Request["kind"], who: number[]): Request[] => who.map((core) => ({ kind, core }));
  const unlock: Request = { kind: "U", core: 0 };
  let requests: Request[];
  let entered: number;
  if (lock === "tas") {
    // The unlock waits behind an exchange from every waiter, and each has asked again by then.
    requests = [...ask("x", all), unlock, ...ask("x", all)];
    entered = waiters + 2;
    return { requests, entered, total: null };
  }
  if (lock === "ttas") {
    // All load the free lock, all try to take it, and all losers but the last to try lose their copy again.
    requests = [unlock, ...ask("r", all), ...ask("x", all), ...ask("r", cores(2, waiters - 1))];
    entered = waiters + 2;
  } else if (lock === "ticket") {
    // The loads come in any order. The next owner's is drawn in the middle.
    const others = cores(2, waiters);
    const before = Math.floor((waiters - 1) / 2);
    requests = [unlock, ...ask("r", [...others.slice(0, before), 1, ...others.slice(before)])];
    entered = before + 2;
  } else {
    // The holder loads the pointer to its successor and stores to the successor's node.
    requests = [{ kind: "r", core: 0 }, unlock, { kind: "r", core: 1 }];
    entered = 3;
  }
  return { requests, entered, total: requests.length };
}
