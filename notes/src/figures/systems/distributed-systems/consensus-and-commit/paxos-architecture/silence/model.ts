// A lease server and a primary that falls silent. Time is real time in
// seconds; messages take no time and both clocks run at the same rate.
//
// P1 holds the lease from 0, renews every RENEW seconds and writes once a
// second. Before each write it checks its own timer, which gives it TERM - EPS
// from the last renewal. The group counts TERM + EPS from the same renewal and
// then grants the lease to P2.
//
// P1 falls silent just after one of its checks and before the write that the
// check allowed. When it wakes it sends that write, then asks for a renewal.

export const TERM = 10;
export const EPS = 1;
export const RENEW = 3;
export const END = 30;
/** Seconds at which P1 may fall silent: one of its write times. */
export const SILENT_MIN = 3.5;
export const SILENT_MAX = 11.5;
/** Waking at END stands for never waking: a crash. */
export const NEVER = END;
export const STEP = 0.5;

export interface Setting {
  silent: number;
  wake: number;
}

export interface Run extends Setting {
  /** P1's last renewal before it fell silent. */
  renewed: number;
  /** When the group grants the lease to P2; null if P1 woke in time to renew. */
  grant: number | null;
  /** Every decision the group makes: the first grant, renewals, P2's grant and renewals. */
  decisions: number[];
  /** Spans in which each primary's own check passes. */
  may1: [number, number][];
  may2: [number, number][];
  writes1: number[];
  writes2: number[];
  /** The write allowed by the check at `silent`, sent on waking; null after a crash. */
  held: number | null;
  /** Seconds in which nobody serves. */
  gap: number;
}

export const DEFAULT: Setting = { silent: 7.5, wake: 21 };

export function clamp(s: Setting): Setting {
  const silent = Math.max(SILENT_MIN, Math.min(SILENT_MAX, Math.round(s.silent - 0.5) + 0.5));
  const wake = Math.max(silent + STEP, Math.min(NEVER, Math.round(s.wake / STEP) * STEP));
  return { silent, wake };
}

const every = (from: number, to: number, step: number): number[] => {
  const out = [];
  for (let t = from; t < to; t += step) out.push(t);
  return out;
};

export function simulate(setting: Setting): Run {
  const { silent, wake } = clamp(setting);
  const crashed = wake >= NEVER;
  const renewed = RENEW * Math.floor(silent / RENEW);
  const expiry = renewed + TERM + EPS;
  const base = { silent, wake, renewed, held: crashed ? null : wake };
  const before = every(0.5, silent, 1);
  const early = every(0, renewed + RENEW, RENEW);
  if (wake < expiry) {
    // The group still counts the lease as P1's, so it can extend it.
    return {
      ...base,
      grant: null,
      decisions: [...early, ...every(wake, END, RENEW)],
      may1: wake < renewed + TERM - EPS ? [[0, END]] : [[0, renewed + TERM - EPS], [wake, END]],
      may2: [],
      writes1: [...before, ...every(wake + 1, END, 1)],
      writes2: [],
      gap: wake - silent,
    };
  }
  return {
    ...base,
    grant: expiry,
    decisions: [...early, ...every(expiry, END, RENEW)],
    may1: [[0, renewed + TERM - EPS]],
    may2: [[expiry, END]],
    writes1: before,
    writes2: every(expiry + 0.5, END, 1),
    gap: expiry - silent,
  };
}

/** Is the held write sent while P2 has the lease? */
export const isLate = (r: Run): boolean => r.held !== null && r.grant !== null && r.held >= r.grant;
