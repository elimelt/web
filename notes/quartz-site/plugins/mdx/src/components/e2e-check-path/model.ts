// The end-to-end check path's model: a Monte Carlo simulation of careful file
// transfer, a file of 1,000 packets moved from disk A through host A, link 1,
// a gateway, link 2 and host B to disk B, with the faults and checks the
// reader places on those components.
//
// Faults:
// - a disk error at either disk, a memory error in either host, and a
//   byte-swap in the gateway's memory each damage a packet with probability
//   CORRUPT as it passes (one swapped pair per million bytes copied, for
//   1,000-byte packets);
// - link loss drops each transmission on that link with probability p;
// - link noise damages each transmission on that link with probability CORRUPT.
// Checks:
// - a hop checksum is computed by the sender of a link and verified by its
//   receiver, so it covers only damage done on that link; a failed check
//   discards the packet, which then counts as lost on that link;
// - link retransmission resends a packet lost (or discarded) on that link until
//   it gets across;
// - the end-to-end check: B writes the file, reads it back, checksums it and
//   compares with A's checksum of the original; a mismatch or a missing packet
//   makes A send the whole file again.
// Checksums are taken to catch all the damage they cover.

import { mulberry32 } from "../../shared/random";

export const PACKETS = 1000;
export const CORRUPT = 0.001;
export const LOSS_RATES = [0, 0.001, 0.01] as const;

export type Site = "diskA" | "hostA" | "link1" | "gw" | "link2" | "hostB" | "diskB";
export const SITES: Site[] = ["diskA", "hostA", "link1", "gw", "link2", "hostB", "diskB"];
export type Link = "link1" | "link2";
export const LINKS: Link[] = ["link1", "link2"];

export interface LinkConfig {
  loss: number;
  noise: boolean;
  hop: boolean;
  arq: boolean;
}

export interface Config {
  /** A corrupting fault at a disk, host or the gateway. */
  fault: Record<"diskA" | "hostA" | "gw" | "hostB" | "diskB", boolean>;
  link: Record<Link, LinkConfig>;
  e2e: boolean;
}

export const NODE_FAULTS = ["diskA", "hostA", "gw", "hostB", "diskB"] as const;

export const blank = (): Config => ({
  fault: { diskA: false, hostA: false, gw: false, hostB: false, diskB: false },
  link: {
    link1: { loss: 0, noise: false, hop: false, arq: false },
    link2: { loss: 0, noise: false, hop: false, arq: false },
  },
  e2e: false,
});

export const cloneConfig = (c: Config): Config => ({
  fault: { ...c.fault },
  link: { link1: { ...c.link.link1 }, link2: { ...c.link.link2 } },
  e2e: c.e2e,
});

/** The MIT case: checksums on every hop, a gateway that swaps bytes in memory, no end-to-end check. */
export function presetMit(): Config {
  const c = blank();
  c.fault.gw = true;
  c.link.link1.hop = c.link.link2.hop = true;
  return c;
}

/** The note's lossy link: p = 0.01 on one link, recovered only by the end-to-end check. */
export function presetLossy(): Config {
  const c = blank();
  c.link.link1.loss = 0.01;
  c.e2e = true;
  return c;
}

// ---- Sampling. Every count is drawn exactly, by skipping ahead a geometric
// number of trials to the next event, so rare events cost nothing.

/** Number of successes before the first failure, failure probability f. */
function skip(rand: () => number, f: number): number {
  if (f <= 0) return Infinity;
  if (f >= 1) return 0;
  return Math.floor(Math.log(1 - rand()) / Math.log(1 - f));
}

/** Binomial(n, q). */
export function binomial(rand: () => number, n: number, q: number): number {
  if (q <= 0 || n <= 0) return 0;
  let k = 0;
  let i = skip(rand, q);
  while (i < n) {
    k++;
    i += 1 + skip(rand, q);
  }
  return k;
}

/** Failed transmissions before n successes, each transmission failing with probability f. */
export function failuresBefore(rand: () => number, n: number, f: number): number {
  if (f <= 0 || n <= 0) return 0;
  let fails = 0;
  let ok = skip(rand, f);
  while (ok < n) {
    fails++;
    ok += skip(rand, f);
  }
  return fails;
}

export type Outcome = "ok" | "corrupt" | "incomplete";

export interface Attempt {
  outcome: Outcome;
  /** Transmissions on each link during this attempt. */
  sends: Record<Link, number>;
}

/** One pass of the whole file along the path. */
export function attempt(c: Config, rand: () => number): Attempt {
  let alive = PACKETS;
  let damaged = 0;
  let lost = 0;
  const sends = { link1: 0, link2: 0 };
  const node = (on: boolean) => {
    if (on) damaged += binomial(rand, alive, CORRUPT);
  };
  const link = (name: Link) => {
    const l = c.link[name];
    const noise = l.noise ? CORRUPT : 0;
    // A transmission fails the link if lost, or if damaged and caught by the hop checksum.
    const fail = 1 - (1 - l.loss) * (1 - (l.hop ? noise : 0));
    if (l.arq) {
      sends[name] += alive + failuresBefore(rand, alive, fail);
    } else {
      sends[name] += alive;
      const gone = binomial(rand, alive, fail);
      lost += gone;
      alive -= gone;
    }
    // Damage the hop checksum does not cover reaches the next node.
    if (!l.hop) damaged += binomial(rand, alive, noise);
  };
  node(c.fault.diskA);
  node(c.fault.hostA);
  link("link1");
  node(c.fault.gw);
  link("link2");
  node(c.fault.hostB);
  node(c.fault.diskB);
  return { outcome: lost > 0 ? "incomplete" : damaged > 0 ? "corrupt" : "ok", sends };
}

/** Exact probability that one attempt delivers every packet undamaged. */
export function attemptSuccess(c: Config): number {
  let s = 1;
  for (const k of NODE_FAULTS) if (c.fault[k]) s *= 1 - CORRUPT;
  for (const name of LINKS) {
    const l = c.link[name];
    const noise = l.noise ? CORRUPT : 0;
    if (l.arq) s *= l.hop ? 1 : 1 - noise;
    else s *= (1 - l.loss) * (1 - noise);
  }
  return s ** PACKETS;
}

/** Expected whole-file attempts when the end-to-end check retries until success. */
export const expectedAttempts = (c: Config): number => 1 / attemptSuccess(c);

export const ATTEMPT_CAP = 300_000;
export const MAX_TRANSFERS = 400;
/** The simulation stops once it has run this many attempts in all, so a hopeless setup ends quickly. */
export const WORK = 10_000_000;

export interface Stats {
  transfers: number;
  /** Transfers that ended with a file the transfer reported as delivered but that was damaged. */
  corrupt: number;
  /** Transfers that ended with packets missing (no end-to-end retry to recover them). */
  incomplete: number;
  /** Transfers abandoned after ATTEMPT_CAP attempts. */
  gaveUp: number;
  attempts: number;
  sends: Record<Link, number>;
  /** Attempts so far in the transfer under way. */
  current: number;
  done: boolean;
}

export const emptyStats = (): Stats => ({
  transfers: 0,
  corrupt: 0,
  incomplete: 0,
  gaveUp: 0,
  attempts: 0,
  sends: { link1: 0, link2: 0 },
  current: 0,
  done: false,
});

/**
 * Makes up to `budget` more attempts, ending transfers and starting new ones
 * as it goes, and returns the updated totals. A transfer may span calls, so
 * the result depends only on the config and the generator, never on how the
 * work was split. Call again until done.
 */
export function advance(c: Config, rand: () => number, st: Stats, budget: number): Stats {
  let used = 0;
  while (!st.done && used < budget) {
    const a = attempt(c, rand);
    used++;
    st.attempts++;
    st.current++;
    st.sends.link1 += a.sends.link1;
    st.sends.link2 += a.sends.link2;
    if (c.e2e && a.outcome !== "ok" && st.current < ATTEMPT_CAP) continue;
    st.transfers++;
    st.current = 0;
    if (c.e2e && a.outcome !== "ok") st.gaveUp++;
    else if (a.outcome === "corrupt") st.corrupt++;
    else if (a.outcome === "incomplete") st.incomplete++;
    if (st.transfers >= MAX_TRANSFERS || st.attempts >= WORK) st.done = true;
  }
  return st;
}

export const SEED = 1984;

export function simulate(c: Config, seed = SEED, rand?: () => number): Stats {
  const r = rand ?? mulberry32(seed);
  const st = emptyStats();
  while (!st.done) advance(c, r, st, Infinity);
  return st;
}
