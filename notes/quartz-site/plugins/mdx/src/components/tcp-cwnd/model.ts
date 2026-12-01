// TCP congestion window simulation, one round trip at a time.
//
// One sender runs Reno (RFC 5681 with SACK-style recovery, one window
// reduction per congestion event) or CUBIC (RFC 9438) alone across a
// bottleneck link with a drop-tail buffer. Each round the sender transmits
// floor(cwnd) packets. Packets beyond the bandwidth-delay product queue at the
// bottleneck and stretch that round's RTT; packets beyond the buffer are
// dropped. Optional random loss drops a packet with probability p, and an
// optional timeout event loses a whole window so the sender waits out the
// retransmission timer (RFC 6298 estimator over the per-round RTT samples).
//
// Simplifications, stated in the figure's caption: recovery takes exactly one
// round however many packets were lost in the window (SACK, RFC 6675), no
// HyStart, no delayed ACKs, no pacing, and the receive window is unlimited.

export type Algo = "reno" | "cubic";
export type Phase = "ss" | "ca" | "fr" | "rto";

export interface Params {
  algo: Algo;
  /** Propagation round-trip time, without queueing, in milliseconds. */
  rttMs: number;
  /** Bottleneck rate in Mbit/s. */
  rateMbps: number;
  /** Bottleneck buffer as a multiple of the bandwidth-delay product. */
  bufferBdp: number;
  /** Initial window in packets (RFC 6928 allows 10). */
  iw: number;
  /** Initial slow-start threshold in packets; Infinity for none. */
  ssthresh0: number;
  /** Probability that any one packet is lost at random. */
  lossRate: number;
  /** Deterministic loss: one loss every this many packets (0 for none). Used by the tests. */
  lossEvery: number;
  /** Time in seconds of a timeout event, or -1 for none. */
  timeoutAt: number;
  /** Simulated duration in seconds. */
  seconds: number;
  /** Lower bound on the RTO in milliseconds (Linux uses 200; RFC 6298 says 1000). */
  rtoMinMs: number;
  /** CUBIC fast convergence (RFC 9438, 4.7); on in RFC 9438 and Linux. */
  fastConvergence: boolean;
  seed: number;
}

/** Bits per packet on the wire (1500-byte packets). */
export const PKT_BITS = 1500 * 8;
/** CUBIC constants from RFC 9438. */
export const C = 0.4;
export const BETA = 0.7;
export const ALPHA_CUBIC = (3 * (1 - BETA)) / (1 + BETA);
/** Reno's multiplicative decrease. */
export const BETA_RENO = 0.5;

export interface Point {
  /** Start of the round, seconds. */
  t: number;
  cwnd: number;
  ssthresh: number;
  phase: Phase;
  /** Length of the round (or of the timeout wait), seconds. */
  dt: number;
}

export interface Event {
  t: number;
  kind: "overflow" | "random" | "periodic" | "timeout";
  /** Window in packets when the event happened. */
  w: number;
  /** For a timeout, the RTO that elapsed, in seconds. */
  rto?: number;
}

export interface Run {
  points: Point[];
  events: Event[];
  /** Bandwidth-delay product and drop threshold, in packets. */
  bdp: number;
  limit: number;
  /** Delivered packets over the simulated time, as Mbit/s and as a share of the link. */
  throughputMbps: number;
  utilization: number;
  /** Time-weighted mean of cwnd over the rounds in which the sender was not waiting on a timer. */
  meanCwnd: number;
  congestionEvents: number;
  timeouts: number;
  /** The RTO the estimator held at the end. */
  rtoMs: number;
  srttMs: number;
}

export const DEFAULTS: Params = {
  algo: "reno",
  rttMs: 20,
  rateMbps: 100,
  bufferBdp: 1,
  iw: 10,
  ssthresh0: Infinity,
  lossRate: 0,
  lossEvery: 0,
  timeoutAt: -1,
  seconds: 30,
  rtoMinMs: 200,
  fastConvergence: true,
  seed: 1,
};

/** RFC 6298 smoothed RTT and RTO, one sample per round. */
export class RtoEstimator {
  srtt = NaN;
  rttvar = NaN;
  constructor(
    public minRto: number,
    public maxRto = 120,
    public g = 0.001,
  ) {}
  sample(r: number): void {
    if (Number.isNaN(this.srtt)) {
      this.srtt = r;
      this.rttvar = r / 2;
    } else {
      // RTTVAR is updated first, with the old SRTT (RFC 6298, 2.3)
      this.rttvar = 0.75 * this.rttvar + 0.25 * Math.abs(this.srtt - r);
      this.srtt = 0.875 * this.srtt + 0.125 * r;
    }
  }
  get rto(): number {
    if (Number.isNaN(this.srtt)) return Math.max(1, this.minRto); // RFC 6298 2.1: 1 s before any sample
    return Math.min(this.maxRto, Math.max(this.minRto, this.srtt + Math.max(this.g, 4 * this.rttvar)));
  }
}

/** CUBIC's window function W_cubic(t) = C (t - K)^3 + W_max (RFC 9438, eq. 1). */
export const wCubic = (t: number, k: number, wMax: number): number => C * (t - k) ** 3 + wMax;
/** K = cbrt((W_max - cwnd_epoch) / C) (RFC 9438, eq. 2). */
export const cubicK = (wMax: number, cwndEpoch: number): number => Math.cbrt(Math.max(0, wMax - cwndEpoch) / C);

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function simulate(input: Partial<Params>): Run {
  const p: Params = { ...DEFAULTS, ...input };
  const pktRate = (p.rateMbps * 1e6) / PKT_BITS; // packets per second
  const base = p.rttMs / 1000;
  const bdp = pktRate * base;
  const buffer = Math.max(1, Math.round(p.bufferBdp * bdp));
  const limit = bdp + buffer;
  const rand = mulberry(p.seed);
  const est = new RtoEstimator(p.rtoMinMs / 1000);

  let t = 0;
  let cwnd = p.iw;
  let ssthresh = p.ssthresh0;
  let recovering = false;
  let timeoutDone = p.timeoutAt < 0;
  let sincePeriodic = 0;
  // CUBIC state
  let wMax = 0;
  let epoch = -1;
  let k = 0;
  let wEst = 0;

  const points: Point[] = [];
  const events: Event[] = [];
  let delivered = 0;
  let cwndArea = 0;
  let activeTime = 0;

  const reduce = (w: number): void => {
    if (p.algo === "reno") {
      ssthresh = Math.max(w * BETA_RENO, 2);
    } else {
      // fast convergence (RFC 9438, 4.7)
      wMax = p.fastConvergence && w < wMax ? (w * (1 + BETA)) / 2 : w;
      ssthresh = Math.max(w * BETA, 2);
      epoch = -1;
    }
  };

  while (t < p.seconds) {
    if (!timeoutDone && t >= p.timeoutAt) {
      // The whole window is lost; nothing returns until the timer fires.
      timeoutDone = true;
      const rto = est.rto;
      const w = Math.floor(cwnd);
      points.push({ t, cwnd, ssthresh, phase: "rto", dt: rto });
      events.push({ t, kind: "timeout", w, rto });
      reduce(w);
      cwnd = 1; // loss window (RFC 5681, 3.1)
      recovering = false;
      t += rto;
      continue;
    }

    const w = Math.max(1, Math.floor(cwnd));
    const slowStart = !recovering && cwnd < ssthresh;
    const queued = Math.min(Math.max(0, w - bdp), buffer);
    const rtt = base + queued / pktRate;
    // A window larger than the BDP plus the buffer overflows. In slow start
    // each returning ACK releases two packets, so the queue also grows by one
    // per ACK and overflows once half the window exceeds the buffer; the first
    // drop is then packet 2 * buffer of the round.
    let firstDrop = w > limit ? Math.floor(limit) : Infinity;
    if (slowStart && w / 2 > buffer) firstDrop = Math.min(firstDrop, 2 * buffer);
    const overflow = Number.isFinite(firstDrop) ? Math.max(1, w - firstDrop) : 0;
    let kind: Event["kind"] | null = overflow > 0 ? "overflow" : null;
    let lost = overflow;
    if (p.lossRate > 0) {
      const u = rand();
      const pAny = 1 - (1 - p.lossRate) ** w;
      if (u < pAny) {
        if (kind === null) firstDrop = Math.floor((u / pAny) * w);
        kind ??= "random";
        lost += 1;
      }
    }
    if (p.lossEvery > 0) {
      sincePeriodic += w;
      if (sincePeriodic >= p.lossEvery) {
        sincePeriodic -= p.lossEvery;
        kind ??= "periodic";
        lost += 1;
      }
    }
    const phase: Phase = recovering ? "fr" : cwnd < ssthresh ? "ss" : "ca";
    points.push({ t, cwnd, ssthresh, phase, dt: rtt });
    delivered += Math.max(0, w - lost);
    cwndArea += cwnd * rtt;
    activeTime += rtt;
    est.sample(rtt);
    const tStart = t;
    t += rtt;

    if (recovering) {
      // The recovery round ends; congestion avoidance resumes at cwnd = ssthresh.
      recovering = false;
      if (kind === null) continue;
    }
    if (kind !== null) {
      // The loss is detected about one round later, from ACKs for the packets
      // sent after it. In slow start every ACK for a packet before the hole
      // has grown cwnd by one in the meantime (RFC 5681, 3.1).
      const atDetection = slowStart && Number.isFinite(firstDrop) ? w + firstDrop : w;
      events.push({ t: tStart, kind, w: atDetection });
      reduce(atDetection);
      cwnd = ssthresh;
      recovering = true;
      continue;
    }

    if (cwnd < ssthresh) {
      // Slow start: one packet per ACK doubles cwnd each round, up to ssthresh.
      cwnd = Math.min(2 * cwnd, ssthresh);
      continue;
    }
    if (p.algo === "reno") {
      cwnd += 1; // one packet per round (RFC 5681, 3.1)
      continue;
    }
    // CUBIC congestion avoidance. The epoch starts at the first round of
    // congestion avoidance after a reduction (or after slow start).
    if (epoch < 0) {
      epoch = tStart;
      if (wMax < cwnd) {
        wMax = cwnd;
        k = 0;
      } else {
        k = cubicK(wMax, cwnd);
      }
      wEst = cwnd;
    }
    const elapsed = t - epoch;
    // Reno-friendly estimate (RFC 9438, 4.3): alpha_cubic per round until it reaches W_max, then 1.
    wEst += wEst >= wMax ? 1 : ALPHA_CUBIC;
    const target = Math.min(Math.max(wCubic(elapsed + rtt, k, wMax), cwnd), 1.5 * cwnd);
    cwnd = wCubic(elapsed, k, wMax) < wEst ? Math.max(wEst, cwnd) : target;
  }

  const T = Math.max(t, 1e-9);
  const throughputMbps = (delivered * PKT_BITS) / T / 1e6;
  return {
    points,
    events,
    bdp,
    limit,
    throughputMbps,
    utilization: throughputMbps / p.rateMbps,
    meanCwnd: activeTime > 0 ? cwndArea / activeTime : 0,
    congestionEvents: events.filter((e) => e.kind !== "timeout").length,
    timeouts: events.filter((e) => e.kind === "timeout").length,
    rtoMs: est.rto * 1000,
    srttMs: est.srtt * 1000,
  };
}

/**
 * Mathis et al. (1997): a Reno sender with one loss per 1/p packets and no
 * delayed ACKs averages sqrt(3 / (2p)) packets per RTT. Returned in Mbit/s.
 */
export function mathisMbps(rttMs: number, p: number): number {
  return ((PKT_BITS / (rttMs / 1000)) * Math.sqrt(3 / (2 * p))) / 1e6;
}

/**
 * RFC 9438, section 5: CUBIC's average window under deterministic loss rate p,
 * ((C (3 + beta)) / (4 (1 - beta)))^(1/4) * RTT^(3/4) / p^(3/4), RTT in seconds.
 */
export function cubicAvgWindow(rttMs: number, p: number): number {
  return ((C * (3 + BETA)) / (4 * (1 - BETA))) ** 0.25 * (rttMs / 1000) ** 0.75 / p ** 0.75;
}
