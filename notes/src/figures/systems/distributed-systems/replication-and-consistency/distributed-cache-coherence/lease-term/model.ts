// Gray and Cheriton's leases on one item: three caches read it, one write
// changes it. A cache that reads without a valid lease asks the server and gets
// the price with a new lease. A write needs the approval of every holder; one
// that can't be reached is waited out. Messages take no time here. The caches
// have been reading for a long time when the minute begins, so each is
// somewhere within a lease of its own.

export const SPAN = 60; // seconds drawn
/** Reads per second and cache, as in the trace behind the 1989 paper. */
export const RATE = 0.864;
export const CACHES = 3;
export const MAX_TERM = 60;

export type Kind = "ask" | "hit" | "lost"; // went to the server, served by the cache, or no way to answer
export interface Read {
  t: number;
  kind: Kind;
  old: boolean; // answered with the old price
}
export interface Lease {
  from: number;
  to: number;
  old: boolean;
}
export interface Lane {
  reads: Read[];
  leases: Lease[];
}
export interface Run {
  lanes: Lane[];
  done: number; // when the write takes effect
  asked: number;
  total: number; // reads that got an answer
}

/** Random moments at an even rate, the same ones every time (mulberry32). */
export function arrivals(seed: number, span = SPAN, rate = RATE): number[] {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: number[] = [];
  for (let t = -Math.log(1 - next()) / rate; t < span; t += -Math.log(1 - next()) / rate) out.push(t);
  return out;
}
export const READS: number[][] = [11, 74, 13].map((s) => arrivals(s));
/** How far each cache is through its round of lease and gap when the minute begins, from 0 to 1. */
export const PHASE: number[] = [0.3, 0.8, 0.55];

/** The lease a cache holds at 0. A round is one term and then, on average, 1 / RATE until the next read. */
export function held(term: number, phase: number, rate = RATE): Lease[] {
  const past = phase * (term + 1 / rate);
  return past < term ? [{ from: -past, to: term - past, old: true }] : [];
}

/** `cut[i]`: cache i can't be reached from the moment the write arrives. */
export function run(term: number, write: number, cut: readonly boolean[], reads: number[][] = READS, phase: number[] = PHASE): Run {
  // A cache alone, up to the write: which leases does it hold?
  const before = reads.map((times, i) => {
    const leases = held(term, phase[i]);
    for (const t of times) {
      if (t >= write) break;
      if (!leases.length || t >= leases.at(-1)!.to) leases.push({ from: t, to: t + term, old: true });
    }
    return leases;
  });
  const end = (i: number) => before[i].at(-1)?.to ?? 0;
  const done = Math.max(write, ...reads.map((_, i) => (cut[i] ? end(i) : 0)));

  let asked = 0;
  let total = 0;
  const lanes = reads.map((times, i): Lane => {
    const leases = before[i].map((l) => ({ ...l }));
    // A cache that can be reached gives its lease back when it is asked.
    if (!cut[i] && leases.length && end(i) > write) leases.at(-1)!.to = write;
    const out = times.map((t): Read => {
      if (t < write) return { t, kind: before[i].some((l) => l.from === t) ? "ask" : "hit", old: true };
      const l = leases.at(-1);
      if (l && t < l.to) return { t, kind: "hit", old: l.old };
      if (cut[i]) return { t, kind: "lost", old: false };
      // While the write waits the server answers, and grants nothing.
      if (t < done) return { t, kind: "ask", old: true };
      leases.push({ from: t, to: t + term, old: false });
      return { t, kind: "ask", old: false };
    });
    for (const r of out) {
      if (r.kind === "lost") continue;
      total++;
      if (r.kind === "ask") asked++;
    }
    return { reads: out, leases };
  });
  return { lanes, done, asked, total };
}

/** The share of reads that reach the server when nobody writes: one per term plus the wait for the next read. */
export const share = (term: number, rate = RATE): number => 1 / (1 + rate * term);

/**
 * How long a write waits on average for `n` caches that are cut off. Each holds
 * a lease with probability 1 - share, and then any remaining time up to a term
 * is equally likely; the write waits for the longest.
 */
export function meanWait(term: number, n: number, rate = RATE): number {
  const p = 1 - share(term, rate);
  return p === 0 ? 0 : term * (1 - (1 - (1 - p) ** (n + 1)) / (p * (n + 1)));
}
