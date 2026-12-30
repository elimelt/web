// One sender with a fixed window, a path of three links whose middle one is
// slow, and a receiver that acknowledges every packet. Every link sends one
// packet after another and has a queue without a limit before it.
//
// Times are whole nanoseconds, so that a packet that arrives at the very
// moment the slow link falls idle does so exactly.

export const MS = 1_000_000;
export const FAST_TX = 240_000; // 1,500 bytes at 50 Mbit/s
export const SLOW_TX = 1_200_000; // the same at 10 Mbit/s
const ACK_SHARE = 40 / 1500; // an acknowledgement is headers only
export const FAST_ACK = FAST_TX * ACK_SHARE;
export const D_FAST = 900_000; // propagation delay of each fast link
export const D_SLOW = 3_337_600; // makes the empty path 12 ms, there and back
export const HOLD = 6 * MS;
export const KEEP = 40 * MS; // how long a packet that is done stays in the record

/** A crossing of one link: when the first bit goes in, and how long it takes until the last does. */
export interface Hop { at: number; tx: number }

export interface Packet {
  n: number;
  /** Fast link, slow link, fast link. */
  data: Hop[];
  /** When it had arrived whole at the first router. */
  router: number;
  ack: Hop[];
  /** When its acknowledgement reached the first router on the way back. */
  ackRouter: number;
  /** When its acknowledgement reached the sender. */
  done: number;
}

interface Event { t: number; order: number; run: () => void }

export class Path {
  now = 0;
  packets: Packet[] = [];
  acked = 0;
  sent = 0;
  /** The round trip that the last acknowledgement ended. */
  trip = 0;
  heldUntil = 0;
  window: number;
  slowTx: number;
  private events: Event[] = [];
  private order = 0;
  private free = [0, 0, 0, 0, 0, 0]; // when each link and direction is idle again

  constructor(window: number, half = false) {
    this.window = window;
    this.slowTx = half ? 2 * SLOW_TX : SLOW_TX;
    this.fill();
  }

  get inFlight(): number {
    return this.sent - this.acked;
  }

  setWindow(w: number): void {
    this.window = w;
    this.fill();
  }

  setHalf(half: boolean): void {
    this.slowTx = half ? 2 * SLOW_TX : SLOW_TX;
  }

  /** Acknowledgements that reach the first router from now on wait there, then go on together. */
  hold(): void {
    if (this.now < this.heldUntil) return;
    this.heldUntil = this.now + HOLD;
  }

  advance(to: number): void {
    for (;;) {
      let first = -1;
      for (let i = 0; i < this.events.length; i++) {
        const e = this.events[i];
        const b = this.events[first];
        if (e.t <= to && (!b || e.t < b.t || (e.t === b.t && e.order < b.order))) first = i;
      }
      if (first < 0) break;
      const [e] = this.events.splice(first, 1);
      this.now = e.t;
      e.run();
    }
    this.now = to;
    if (this.packets.length && this.packets[0].done < to - KEEP) this.packets = this.packets.filter((p) => p.done >= to - KEEP);
  }

  private later(t: number, run: () => void): void {
    this.events.push({ t, order: this.order++, run });
  }

  /** Puts something on a link as soon as the link is free, and says when it has arrived whole. */
  private cross(link: number, tx: number, delay: number): { hop: Hop; there: number } {
    const at = Math.max(this.now, this.free[link]);
    this.free[link] = at + tx;
    return { hop: { at, tx }, there: at + tx + delay };
  }

  /** The whole of the sender's rule. */
  private fill(): void {
    while (this.inFlight < this.window) this.send();
  }

  private send(): void {
    const p: Packet = { n: ++this.sent, data: [], router: Infinity, ack: [], ackRouter: Infinity, done: Infinity };
    this.packets.push(p);
    const one = this.cross(0, FAST_TX, D_FAST);
    p.data.push(one.hop);
    this.later(one.there, () => {
      p.router = this.now;
      const two = this.cross(1, this.slowTx, D_SLOW);
      p.data.push(two.hop);
      this.later(two.there, () => {
        const three = this.cross(2, FAST_TX, D_FAST);
        p.data.push(three.hop);
        this.later(three.there, () => this.acknowledge(p));
      });
    });
  }

  private acknowledge(p: Packet): void {
    const one = this.cross(3, FAST_ACK, D_FAST);
    p.ack.push(one.hop);
    this.later(one.there, () => {
      const two = this.cross(4, this.slowTx * ACK_SHARE, D_SLOW);
      p.ack.push(two.hop);
      this.later(two.there, () => {
        p.ackRouter = this.now;
        const wait = Math.max(this.now, this.heldUntil);
        this.later(wait, () => {
          const three = this.cross(5, FAST_ACK, D_FAST);
          p.ack.push(three.hop);
          this.later(three.there, () => {
            p.done = this.now;
            this.acked = p.n;
            this.trip = this.now - p.data[0].at;
            this.fill();
          });
        });
      });
    });
  }

  /** Packets that wait before the slow link, the next one first. */
  waiting(): Packet[] {
    return this.packets.filter((p) => p.router <= this.now && (!p.data[1] || p.data[1].at > this.now));
  }

  /** Acknowledgements held at the first router. */
  held(): Packet[] {
    return this.packets.filter((p) => p.ackRouter <= this.now && !p.ack[2]);
  }

  /** Share of the time from `from` until now in which the slow link was sending. */
  busy(from: number): number {
    let sum = 0;
    for (const p of this.packets) {
      const h = p.data[1];
      if (h) sum += Math.max(0, Math.min(this.now, h.at + h.tx) - Math.max(from, h.at));
    }
    return sum / (this.now - from);
  }
}

/** A path that has settled: `ms` after its first packet. */
export function settled(window: number, half = false, ms = 120): Path {
  const p = new Path(window, half);
  p.advance(ms * MS);
  return p;
}
