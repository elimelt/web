// A round-based, deterministic simulation of pre-copy live migration, using
// expected values rather than random draws.
//
// The guest has W pages that the workload writes; the link sends B pages per
// second. Round 0 sends all W pages. Round i sends the D_i pages that were
// dirtied during round i - 1, which takes t_i = D_i / B seconds. While it
// runs, the guest writes r pages per second at uniformly random pages, so the
// expected number of distinct pages dirtied in t seconds is
//
//   uniform:  W (1 - exp(-r t / W))
//   hot set:  h W (1 - exp(-f r t / (h W))) + (1 - h) W (1 - exp(-(1 - f) r t / ((1 - h) W)))
//
// where a fraction h of the pages receives a fraction f of the writes. When
// the pages dirtied in the last round can be sent within the downtime limit
// (D / B <= limit), the guest stops and those pages are sent: that time is
// the downtime. A migration still running after 150 s is given up.
//
// Auto-converge follows QEMU 8.2 (migration/ram.c, migration_trigger_throttle
// and mig_throttle_guest_down; defaults in migration/options.c): at a dirty
// bitmap sync that comes more than 1 s after the last check, QEMU compares the
// bytes dirtied since that check with the bytes transferred since it. If the
// dirtied bytes exceed 50% of the transferred bytes a counter increments (it
// is not reset by a period below the threshold); when it reaches 2 the
// throttle steps, to 20% the first time and by 10 points after that, up to
// 99%, and the counter resets. Approximation: QEMU syncs whenever a pass over
// the bitmap ends, and in this model a pass is exactly one round, so the check
// runs at the end of each round and a period is one or more whole rounds.
//
// The throttle takes a share of the vCPU's time. A CPU-bound writer loses
// that share of its writes; a wall-clock-paced writer (the measured dirty.c,
// which writes until it has caught up with elapsed_time * rate) catches up
// after each throttled slice, so its rate does not change.

export const W = 65536; // pages in the written buffer (256 MiB of 4 KiB pages)
export const B = 8192; // pages per second the link sends (32 MiB/s)
export const DOWNTIME_S = 0.3;
export const LIMIT_S = 150;
export const PAGE_BYTES = 4096;
export const HOT_FRACTION = 0.1; // h: share of pages in the hot set
export const HOT_WRITES = 0.9; // f: share of writes that go to the hot set

export const THROTTLE = { trigger: 0.5, initial: 20, increment: 10, max: 99, count: 2, periodS: 1 };

export type Pattern = "uniform" | "hot";
export type Writer = "cpu" | "wall";

export interface Params {
  rate: number; // writes per second, each to one page
  pattern: Pattern;
  autoConverge: boolean;
  writer: Writer;
  W?: number;
  B?: number;
  downtimeS?: number;
  limitS?: number;
  hot?: number;
  hotWrites?: number;
}

export interface Round {
  index: number; // 0 is the full first pass
  start: number; // seconds
  end: number;
  pages: number; // pages sent in this round (dirty at its start)
  throttle: number; // percent of vCPU time taken during this round
  rate: number; // effective write rate during the round
}

export interface Result {
  rounds: Round[];
  converged: boolean;
  finalPages: number; // pages sent while the guest is stopped (converged only)
  downtimeS: number; // NaN when it did not converge
  totalS: number; // end of the stop-and-copy, or the limit
  sentPages: number;
  sentMB: number; // 10^6 bytes
  maxThrottle: number;
  threshold: number; // B * downtime, in pages
}

/** Expected distinct pages dirtied by `rate` writes per second for `t` seconds. */
export function dirtied(rate: number, t: number, pattern: Pattern, w = W, h = HOT_FRACTION, f = HOT_WRITES): number {
  const n = rate * t;
  if (n <= 0) return 0;
  if (pattern === "uniform") return w * -Math.expm1(-n / w);
  const hw = h * w;
  const cw = (1 - h) * w;
  return hw * -Math.expm1((-f * n) / hw) + cw * -Math.expm1((-(1 - f) * n) / cw);
}

/** The next throttle percentage after one step from `now` (0 means not throttled). */
export function throttleStep(now: number): number {
  return now === 0 ? THROTTLE.initial : Math.min(now + THROTTLE.increment, THROTTLE.max);
}

export function simulate(p: Params): Result {
  const w = p.W ?? W;
  const b = p.B ?? B;
  const down = p.downtimeS ?? DOWNTIME_S;
  const limit = p.limitS ?? LIMIT_S;
  const h = p.hot ?? HOT_FRACTION;
  const f = p.hotWrites ?? HOT_WRITES;
  const threshold = b * down;
  const rounds: Round[] = [];
  let t = 0;
  let pages = w;
  let sent = 0;
  let throttle = 0;
  let maxThrottle = 0;
  // Auto-converge bookkeeping, per QEMU's check period.
  let periodS = 0;
  let periodDirty = 0;
  let periodXfer = 0;
  let highCount = 0;
  for (let i = 0; ; i++) {
    const dur = pages / b;
    const rate = p.writer === "cpu" ? p.rate * (1 - throttle / 100) : p.rate;
    const next = dirtied(rate, dur, p.pattern, w, h, f);
    rounds.push({ index: i, start: t, end: t + dur, pages, throttle, rate });
    t += dur;
    sent += pages;
    // The sync at the end of the round.
    if (p.autoConverge) {
      periodS += dur;
      periodDirty += next;
      periodXfer += pages;
      if (periodS > THROTTLE.periodS) {
        if (periodDirty > THROTTLE.trigger * periodXfer && ++highCount >= THROTTLE.count) {
          highCount = 0;
          throttle = throttleStep(throttle);
          maxThrottle = Math.max(maxThrottle, throttle);
        }
        periodS = 0;
        periodDirty = 0;
        periodXfer = 0;
      }
    }
    if (next / b <= down) {
      sent += next;
      return {
        rounds,
        converged: true,
        finalPages: next,
        downtimeS: next / b,
        totalS: t + next / b,
        sentPages: sent,
        sentMB: (sent * PAGE_BYTES) / 1e6,
        maxThrottle,
        threshold,
      };
    }
    if (t >= limit) {
      return {
        rounds,
        converged: false,
        finalPages: 0,
        downtimeS: NaN,
        totalS: limit,
        sentPages: sent,
        sentMB: (sent * PAGE_BYTES) / 1e6,
        maxThrottle,
        threshold,
      };
    }
    pages = next;
  }
}

/**
 * The write rate that dirties `d` distinct pages in `t` seconds under the
 * pattern (the inverse of `dirtied`). For the uniform pattern and t = 1 this
 * is -W ln(1 - d / W).
 */
export function rateForDirtied(d: number, t: number, pattern: Pattern, w = W): number {
  if (d <= 0) return 0;
  if (pattern === "uniform") return (-w * Math.log1p(-Math.min(d, w * (1 - 1e-12)) / w)) / t;
  let lo = 0;
  let hi = 1;
  while (dirtied(hi, t, pattern, w) < d && hi < 1e9) hi *= 2;
  for (let k = 0; k < 100; k++) {
    const mid = (lo + hi) / 2;
    if (dirtied(mid, t, pattern, w) < d) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * QEMU's dirty-pages-rate (migration_update_rates in migration/ram.c) is the
 * number of newly dirty pages counted at each bitmap sync, summed over a
 * check period that ends at the first sync more than 1 s after the last
 * check, divided by the period's length. When rounds are long, a period is one
 * multi-second round, and pages written twice in it count once, so the rate
 * sits well below the write rate. This returns the write rate whose expected
 * dirty-pages-rate, over the measured sync times, has the measured
 * time-weighted median. With one sync per second it reduces to
 * -W ln(1 - D / W).
 */
export function qemuPeriods(syncTimes: number[], periodS = THROTTLE.periodS): { start: number; end: number; windows: number[] }[] {
  const out: { start: number; end: number; windows: number[] }[] = [];
  let last = syncTimes[0];
  let windows: number[] = [];
  for (let i = 1; i < syncTimes.length; i++) {
    windows.push(syncTimes[i] - syncTimes[i - 1]);
    if (syncTimes[i] > last + periodS) {
      out.push({ start: last, end: syncTimes[i], windows });
      last = syncTimes[i];
      windows = [];
    }
  }
  return out;
}

/** The time-weighted median of the dirty-pages-rate QEMU would report for write rate `rate`. */
export function expectedQemuRate(rate: number, syncTimes: number[], pattern: Pattern, w = W): number {
  const periods = qemuPeriods(syncTimes);
  if (periods.length === 0) return 0;
  const endAll = syncTimes[syncTimes.length - 1];
  const vals = periods.map((p, k) => ({
    v: p.windows.reduce((s, t) => s + dirtied(rate, t, pattern, w), 0) / (p.end - p.start),
    hold: (k + 1 < periods.length ? periods[k + 1].end : endAll) - p.end,
  }));
  vals.sort((a, b) => a.v - b.v);
  const total = vals.reduce((s, x) => s + x.hold, 0);
  let acc = 0;
  for (const x of vals) {
    acc += x.hold;
    if (acc >= total / 2) return x.v;
  }
  return vals[vals.length - 1].v;
}

/** Write rate calibrated so that expectedQemuRate matches QEMU's measured value. */
export function calibrateRate(measured: number, syncTimes: number[], pattern: Pattern, w = W): number {
  let lo = 0;
  let hi = 100000;
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (expectedQemuRate(mid, syncTimes, pattern, w) < measured) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
