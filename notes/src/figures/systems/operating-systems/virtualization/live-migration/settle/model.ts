// Where pre-copy settles, for writes spread evenly over the memory: what is
// left shrinks while the link sends more pages than the machine makes stale.

export const PAGES = 65536;
export const PER_MIB = 256;

export interface Setting {
  /** Writes a second. */
  writes: number;
  /** Link in MiB a second. */
  link: number;
  /** Longest stop allowed, in seconds. */
  limit: number;
}

export const FIRST: Setting = { writes: 12000, link: 32, limit: 0.3 };
export const RANGE = {
  writes: { min: 1000, max: 20000, step: 500 },
  link: { min: 16, max: 64, step: 2 },
  limit: { min: 0.1, max: 5, step: 0.1 },
};

export interface Outcome {
  /** Pages sent a second. */
  send: number;
  /** Pages left where both rates are equal; 0 when the link always wins. */
  settles: number;
  /** The shortest stop, however long the copy runs: W/B - W/r. */
  shortest: number;
  /** Pages the limit allows to be left. */
  allowed: number;
  /** Seconds until the limit is met, or null when it never is. */
  after: number | null;
}

/** Pages made stale a second while `left` pages wait: only writes to the others count. */
export const stale = (writes: number, left: number): number => writes * (1 - left / PAGES);

export function outcome(s: Setting): Outcome {
  const send = s.link * PER_MIB;
  const balance = PAGES * (1 - send / s.writes);
  const settles = Math.max(0, balance);
  const shortest = Math.max(0, PAGES / send - PAGES / s.writes);
  const allowed = Math.min(PAGES, send * s.limit);
  const after = allowed > settles ? (PAGES / s.writes) * Math.log((PAGES - balance) / (allowed - balance)) : null;
  return { send, settles, shortest, allowed, after };
}

/** "writes=8000 link=32", in any order and any part, on top of the opening setting. */
export function parse(state: string): Setting {
  const out = { ...FIRST };
  for (const [, name, value] of state.matchAll(/(writes|link|limit)=([\d.]+)/g)) out[name as keyof Setting] = Number(value);
  return out;
}
