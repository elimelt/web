// A discrete-event simulation of a Paxos group used as a lease server, an old
// leaseholder P1 whose process can pause or lose contact with the group and
// whose clock can drift, a successor P2, and a storage server that may check
// Chubby-style sequencers.
//
// Time is real time in seconds. The group's clock and P2's clock are exact;
// P1's clock reads rate * t. The lease rules follow the note:
//   - the holder stops acting EPS before its own timer, started when it sent
//     the request that was granted, reaches TERM;
//   - the group reassigns the lease EPS after TERM on its own clock, counted
//     from when it granted or renewed.
// P1 renews every RENEW seconds and writes every WRITE seconds on its own
// clock, each write preceded by a lease check. Messages take no time.
//
// A pause starts just after one of P1's lease checks, so the write that check
// allowed is issued when the process resumes, without a second check: the
// case Chubby's paper describes. Nothing else happens on P1 while it is
// paused; renewals and checks that fall in the pause are skipped. A partition
// instead leaves P1 running but loses every renewal it sends during it.
//
// Nothing here touches the DOM.

export const TERM = 10;
export const EPS = 1;
export const RENEW = 3;
export const WRITE = 1;
export const FIRST_WRITE = 0.5;
export const T_END = 36;
export const RATE_MIN = 0.6;
export const RATE_MAX = 1.4;
export const DUR_MIN = 0.5;
export const DUR_MAX = 24;

export type Kind = "pause" | "partition";

export interface Setup {
  /** P1's clock rate: its clock reads rate * t at real time t. */
  rate: number;
  kind: Kind;
  /** The fault starts just after P1's lease check for write number `slot` (0-based). */
  slot: number;
  /** Seconds of real time. */
  duration: number;
  sequencers: boolean;
}

export const DEFAULT: Setup = { rate: 1, kind: "pause", slot: 8, duration: 9.6, sequencers: false };

export interface Write {
  from: 1 | 2;
  t: number;
  /** The lease generation in its sequencer: 1 for P1, 2 for P2. */
  gen: number;
  accepted: boolean;
  /** Issued by P1 after the group granted the lease to P2. */
  stale: boolean;
  /** P1's write that was checked before the pause and issued after it. */
  pending: boolean;
}

export interface Renewal {
  t: number;
  outcome: "granted" | "lost" | "refused";
}

export interface Run {
  setup: Setup;
  /** Real time at which P1's fault starts and ends. */
  faultStart: number;
  faultEnd: number;
  /** The group's view: when each of P1's grants ran out on the group's clock (the last one is when it reassigned, if it did). */
  groupLease1: { from: number; to: number }[];
  /** When the group granted the lease to P2, or null. */
  grant2: number | null;
  /** P1's own view: intervals in which its lease check passes, in real time. */
  p1Lease: { from: number; to: number }[];
  renewals: Renewal[];
  writes: Write[];
  /** Why P1 stopped acting as primary, and when. */
  p1Stop: { t: number; why: "expired" | "refused" } | null;
}

/** Real time of P1's write slot k. */
export const slotTime = (rate: number, k: number): number => (FIRST_WRITE + WRITE * k) / rate;
/** Number of write slots P1's schedule has before T_END. */
export const slotCount = (rate: number): number => Math.floor((rate * T_END - FIRST_WRITE) / WRITE) + 1;

export function simulate(setup: Setup): Run {
  const { rate } = setup;
  const local = (t: number) => rate * t;
  const faultStart = slotTime(rate, setup.slot);
  const faultEnd = faultStart + setup.duration;
  const paused = (t: number) => setup.kind === "pause" && t > faultStart && t < faultEnd;
  const cutOff = (t: number) => setup.kind === "partition" && t >= faultStart && t < faultEnd;

  // P1's own events, in real time: lease checks with writes, and renewals.
  type Ev = { t: number; kind: "write" | "renew" | "resume" };
  const evs: Ev[] = [];
  for (let k = 0; slotTime(rate, k) < T_END; k++) evs.push({ t: slotTime(rate, k), kind: "write" });
  for (let j = 1; (RENEW * j) / rate < T_END; j++) evs.push({ t: (RENEW * j) / rate, kind: "renew" });
  if (setup.kind === "pause" && faultEnd < T_END) evs.push({ t: faultEnd, kind: "resume" });
  // At one instant: the resume first (it issues the write held over the
  // pause), then a renewal, then a new lease check.
  const order = { resume: 0, renew: 1, write: 2 };
  evs.sort((a, b) => a.t - b.t || order[a.kind] - order[b.kind]);

  let leaseStartLocal = 0; // P1's timer start, on its clock
  let groupExpiry = TERM + EPS; // on the group's (real) clock
  let groupFrom = 0;
  let holder: 1 | 2 = 1;
  let grant2: number | null = null;
  let stopped: Run["p1Stop"] = null;
  let pendingWrite = false;
  const groupLease1: Run["groupLease1"] = [];
  const p1Lease: Run["p1Lease"] = [];
  const renewals: Renewal[] = [];
  const p1Writes: { t: number; pending: boolean }[] = [];
  let p1From = 0;

  const p1Expiry = () => (leaseStartLocal + TERM - EPS) / rate;
  const valid = (t: number) => local(t) < leaseStartLocal + TERM - EPS;
  const advanceGroup = (t: number) => {
    if (holder === 1 && groupExpiry <= t) {
      groupLease1.push({ from: groupFrom, to: groupExpiry });
      holder = 2;
      grant2 = groupExpiry;
    }
  };
  const stop = (t: number, why: "expired" | "refused") => {
    if (stopped) return;
    stopped = { t, why };
    p1Lease.push({ from: p1From, to: Math.min(t, p1Expiry()) });
  };

  for (const ev of evs) {
    advanceGroup(ev.t);
    if (stopped) continue;
    if (ev.kind === "resume") {
      if (pendingWrite) p1Writes.push({ t: ev.t, pending: true });
      pendingWrite = false;
      continue;
    }
    if (paused(ev.t)) continue;
    if (!valid(ev.t)) {
      stop(p1Expiry(), "expired");
      continue;
    }
    if (ev.kind === "write") {
      if (setup.kind === "pause" && ev.t === faultStart && setup.duration > 0) pendingWrite = true;
      else p1Writes.push({ t: ev.t, pending: false });
      continue;
    }
    // A renewal.
    if (cutOff(ev.t)) {
      renewals.push({ t: ev.t, outcome: "lost" });
    } else if (holder === 1) {
      renewals.push({ t: ev.t, outcome: "granted" });
      p1Lease.push({ from: p1From, to: ev.t });
      p1From = ev.t;
      leaseStartLocal = local(ev.t);
      groupLease1.push({ from: groupFrom, to: ev.t });
      groupFrom = ev.t;
      groupExpiry = ev.t + TERM + EPS;
    } else {
      renewals.push({ t: ev.t, outcome: "refused" });
      stop(ev.t, "refused");
    }
  }
  advanceGroup(T_END);
  if (holder === 1) groupLease1.push({ from: groupFrom, to: Math.min(groupExpiry, T_END) });
  if (!stopped) p1Lease.push({ from: p1From, to: Math.min(p1Expiry(), T_END) });

  // Storage sees both primaries' writes in time order.
  const all: Omit<Write, "accepted">[] = p1Writes.map((w) => ({ from: 1, t: w.t, gen: 1, stale: grant2 !== null && w.t > grant2, pending: w.pending }));
  if (grant2 !== null) {
    for (let t = grant2 + FIRST_WRITE; t < T_END; t += WRITE) all.push({ from: 2, t, gen: 2, stale: false, pending: false });
  }
  all.sort((a, b) => a.t - b.t || b.gen - a.gen);
  let maxGen = 0;
  const writes = all.map((w) => {
    const accepted = !setup.sequencers || w.gen >= maxGen;
    if (accepted) maxGen = Math.max(maxGen, w.gen);
    return { ...w, accepted };
  });

  return { setup, faultStart, faultEnd, groupLease1, grant2, p1Lease, renewals, writes, p1Stop: stopped };
}

/** P1's last successful renewal (or the initial grant) at or before real time t, in real time. */
export const lastGrantBefore = (rate: number, t: number): number => (RENEW * Math.floor((rate * t) / RENEW + 1e-9)) / rate;

/**
 * The closed form for a pause that starts just after a lease check at real
 * time s, with every renewal before it granted: the write that check allowed
 * reaches storage after the group has granted the lease to P2 exactly when the
 * pause outlasts the time the group still counts on P1's lease,
 *
 *   duration > g + TERM + EPS - s,
 *
 * where g is P1's last renewal. In P1's own terms, with `left` the real time
 * its timer still gives it at s, that is left + (TERM + EPS) - (TERM - EPS) / rate.
 */
export function pauseThreshold(rate: number, s: number): number {
  return lastGrantBefore(rate, s) + TERM + EPS - s;
}

/** The same threshold written from P1's view of its lease. */
export function pauseThresholdFromView(rate: number, s: number): number {
  const g = lastGrantBefore(rate, s);
  const left = (rate * g + TERM - EPS - rate * s) / rate;
  return left + (TERM + EPS) - (TERM - EPS) / rate;
}

/**
 * The drift bound: with renewals lost, P1's timer outlasts the group's count
 * exactly when its clock runs slower than (TERM - EPS) / (TERM + EPS).
 */
export const RATE_BOUND = (TERM - EPS) / (TERM + EPS);

export const staleAccepted = (run: Run): Write[] => run.writes.filter((w) => w.stale && w.accepted);
