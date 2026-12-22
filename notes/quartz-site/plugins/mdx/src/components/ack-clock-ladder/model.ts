// The ACK clock model: a discrete-event simulation of one window-limited
// sender, using the ACK-clocking note's worked example. The sender sits on a
// 1 Gb/s access link; the path crosses a router whose 10 Mb/s output link is
// the bottleneck; the round-trip propagation delay is 40 ms (1 ms each way
// between sender and router, 19 ms each way between router and receiver).
// Segments are 1500 bytes and ACKs 40 bytes. Every link is a FIFO queue.
//
// The sender keeps at most W unacknowledged segments and sends a new one as
// soon as a cumulative ACK opens the window; there is no slow start and no
// loss. The receiver ACKs every segment, or with delayed ACKs every second
// segment (RFC 5681, section 4.2), with a 200 ms timer for a lone segment.
//
// On the return path the reader may hold a contiguous run of ACKs at the
// router and release them together when the last of them arrives: ACK
// compression made to order.

export const SEG_BITS = 12000;
export const ACK_BITS = 320;
export const ACCESS_BPS = 1e9;
export const BOTTLENECK_BPS = 10e6;
/** One-way propagation delays in ms. */
export const P_SR = 1;
export const P_RD = 19;
export const DELACK_MS = 200;
export const HORIZON = 130;
/** Events up to this time are simulated, so lines that cross the right edge are drawn. */
export const RUN_UNTIL = HORIZON + 25;

export const TX_SEG_ACCESS = (SEG_BITS / ACCESS_BPS) * 1000;
export const TX_SEG_BN = (SEG_BITS / BOTTLENECK_BPS) * 1000;
export const TX_ACK_ACCESS = (ACK_BITS / ACCESS_BPS) * 1000;
export const TX_ACK_BN = (ACK_BITS / BOTTLENECK_BPS) * 1000;

export interface Config {
  window: number;
  delayed: boolean;
  /** ACK numbers held at the router, as an inclusive range, or null. */
  hold: [number, number] | null;
}

export interface Seg {
  k: number;
  /** When the window let the sender release it. */
  release: number;
  sendStart: number;
  atRouter: number;
  depStart: number;
  depEnd: number;
  atRecv: number;
}

export interface Ack {
  /** Cumulative: every segment up to n has arrived. */
  n: number;
  sent: number;
  atRouter: number;
  /** When it left the router toward the sender; later than atRouter if held. */
  released: number;
  atSender: number;
  held: boolean;
}

export interface Trace {
  config: Config;
  segs: Seg[];
  acks: Ack[];
}

type Event = { t: number; order: number; run: () => void };

class Queue {
  private heap: Event[] = [];
  private order = 0;
  push(t: number, run: () => void) {
    const e = { t, order: this.order++, run };
    const h = this.heap;
    h.push(e);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(h[p], h[i])) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  pop(): Event | undefined {
    const h = this.heap;
    if (!h.length) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && less(h[l], h[m])) m = l;
        if (r < h.length && less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }
}
const less = (a: Event, b: Event) => a.t < b.t || (a.t === b.t && a.order < b.order);

export function simulate(config: Config): Trace {
  const { window: W, delayed, hold } = config;
  const q = new Queue();
  const segs: Seg[] = [];
  const acks: Ack[] = [];
  const heldNow: Ack[] = [];
  let accessFree = 0;
  let bnFree = 0;
  let revBnFree = 0;
  let revAccessFree = 0;
  let next = 1;
  let acked = 0;
  // Receiver state.
  let received = 0;
  let pending = 0;
  let timerToken = 0;

  const release = (t: number) => {
    while (next <= acked + W && t <= HORIZON) {
      const k = next++;
      const sendStart = Math.max(t, accessFree);
      accessFree = sendStart + TX_SEG_ACCESS;
      const seg: Seg = { k, release: t, sendStart, atRouter: accessFree + P_SR, depStart: 0, depEnd: 0, atRecv: 0 };
      segs.push(seg);
      q.push(seg.atRouter, () => atRouter(seg));
    }
  };
  const atRouter = (seg: Seg) => {
    seg.depStart = Math.max(seg.atRouter, bnFree);
    seg.depEnd = seg.depStart + TX_SEG_BN;
    bnFree = seg.depEnd;
    seg.atRecv = seg.depEnd + P_RD;
    q.push(seg.atRecv, () => atRecv(seg.atRecv));
  };
  const sendAck = (t: number) => {
    pending = 0;
    timerToken++;
    const start = Math.max(t, revBnFree);
    revBnFree = start + TX_ACK_BN;
    const ack: Ack = { n: received, sent: start, atRouter: revBnFree + P_RD, released: 0, atSender: 0, held: false };
    acks.push(ack);
    q.push(ack.atRouter, () => ackAtRouter(ack));
  };
  const atRecv = (t: number) => {
    received += 1;
    pending += 1;
    if (!delayed || pending >= 2) sendAck(t);
    else {
      const token = ++timerToken;
      q.push(t + DELACK_MS, () => token === timerToken && pending > 0 && sendAck(t + DELACK_MS));
    }
  };
  const toSender = (ack: Ack, t: number) => {
    ack.released = t;
    const start = Math.max(t, revAccessFree);
    revAccessFree = start + TX_ACK_ACCESS;
    ack.atSender = revAccessFree + P_SR;
    q.push(ack.atSender, () => atSender(ack));
  };
  const ackAtRouter = (ack: Ack) => {
    if (hold && ack.n >= hold[0] && ack.n <= hold[1]) {
      ack.held = true;
      heldNow.push(ack);
      // Release the whole run when its last ACK arrives (or the first ACK past it).
      if (ack.n === hold[1]) for (const a of heldNow.splice(0)) toSender(a, ack.atRouter);
      return;
    }
    if (hold && heldNow.length && ack.n > hold[1]) for (const a of heldNow.splice(0)) toSender(a, ack.atRouter);
    toSender(ack, ack.atRouter);
  };
  const atSender = (ack: Ack) => {
    if (ack.n > acked) {
      acked = ack.n;
      release(ack.atSender);
    }
  };

  release(0);
  for (let e = q.pop(); e && e.t <= RUN_UNTIL; e = q.pop()) e.run();
  return { config, segs, acks };
}

const snapTime = (t: number) => Math.round(t * 1e9) / 1e9;

/** Segments at the router (waiting or being sent) just after time t. */
export function queueAt(trace: Trace, t: number): number {
  const at = snapTime(t);
  return trace.segs.filter((s) => s.depEnd > 0 && snapTime(s.atRouter) <= at && snapTime(s.depEnd) > at).length;
}

/** The queue's step function: [time, segments at the router from then on]. */
export function queueSteps(trace: Trace): [number, number][] {
  const changes: [number, number][] = [];
  for (const s of trace.segs) {
    if (!s.depEnd) continue;
    // Times are rounded to 1e-9 ms so that an arrival at the instant of a
    // departure counts after it, not as a momentary extra segment.
    changes.push([snapTime(s.atRouter), 1], [snapTime(s.depEnd), -1]);
  }
  changes.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out: [number, number][] = [[0, 0]];
  let n = 0;
  for (const [t, d] of changes) {
    n += d;
    if (out[out.length - 1][0] === t) out[out.length - 1][1] = n;
    else out.push([t, n]);
  }
  return out;
}

export function queuePeak(trace: Trace, from = 0, to = HORIZON): number {
  let peak = 0;
  for (const [t, n] of queueSteps(trace)) if (t >= from && t <= to) peak = Math.max(peak, n);
  return peak;
}

/** The time-average number of segments at the router over [from, to]. */
export function queueMean(trace: Trace, from: number, to: number): number {
  const steps = queueSteps(trace);
  let area = 0;
  for (let i = 0; i < steps.length; i++) {
    const a = Math.max(from, steps[i][0]);
    const b = Math.min(to, i + 1 < steps.length ? steps[i + 1][0] : Infinity);
    if (b > a) area += (b - a) * steps[i][1];
  }
  return area / (to - from);
}

/** The base round trip with no queueing: propagation plus every transmission time. */
export const BASE_RTT = 2 * (P_SR + P_RD) + TX_SEG_ACCESS + TX_SEG_BN + TX_ACK_BN + TX_ACK_ACCESS;
/** Bandwidth-delay product in segments, from the propagation delay alone, as in the note. */
export const BDP_SEGMENTS = (BOTTLENECK_BPS * 2 * (P_SR + P_RD)) / 1000 / SEG_BITS;

export interface Readout {
  /** Median gap between consecutive segment arrivals at the receiver after the first window, ms. */
  spacing: number;
  /** min(W/RTT, C) in Mb/s, with the base RTT. */
  predicted: number;
  /** The router queue's peak after the first round trip, and its time average over the last 50 ms. */
  peak: number;
  mean: number;
  /** The held ACKs: how many, when released, and the sender's response. */
  burst: { acks: number; at: number; segments: number; gap: number; peak: number } | null;
}

export function readout(trace: Trace): Readout {
  const { segs, acks, config } = trace;
  const arrivals = segs.filter((s) => s.atRecv > 0 && s.atRecv <= HORIZON && s.k > config.window).map((s) => s.atRecv);
  const gaps = arrivals.slice(1).map((t, i) => t - arrivals[i]).sort((a, b) => a - b);
  const spacing = gaps.length ? gaps[Math.floor(gaps.length / 2)] : NaN;
  const predicted = Math.min((config.window * SEG_BITS) / (BASE_RTT * 1000), BOTTLENECK_BPS / 1e6);
  let burst: Readout["burst"] = null;
  const held = acks.filter((a) => a.held);
  if (held.length && held.every((a) => a.released > 0)) {
    const at = held[held.length - 1].released;
    // Segments the sender released in response to the held ACKs arriving.
    const arrive = new Set(held.map((a) => a.atSender));
    const sent = segs.filter((s) => arrive.has(s.release));
    const gap = sent.length > 1 ? sent[1].sendStart - sent[0].sendStart : NaN;
    const last = sent[sent.length - 1];
    // The router's queue the moment the whole burst has arrived.
    burst = { acks: held.length, at, segments: sent.length, gap, peak: last ? queueAt(trace, last.atRouter) : 0 };
  }
  return { spacing, predicted, peak: queuePeak(trace, BASE_RTT), mean: queueMean(trace, HORIZON - 50, HORIZON), burst };
}
