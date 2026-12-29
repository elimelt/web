// One sender and one slow link, packet by packet. The sender may have `window`
// packets unreported at a time. The link serves them in order, holds up to
// QUEUE of them, and drops the rest. Each delivered packet is acknowledged, and
// that is all the sender hears.
//
// Reno (RFC 5681) and CUBIC (RFC 9438) set the window from those ACKs, with
// one cut per round of losses, as with SACK. Left out: delayed ACKs, pacing,
// HyStart, and flows other than the one whose arrival changes the link's rate.

export type Driver = "reno" | "cubic" | "hand";

/** Seconds from sending a packet to its ACK when the queue is empty. */
export const TRIP = 0.1;
/** Packets the link's queue holds. */
export const QUEUE = 150;
export const SECONDS = 60;
/** One point of the drawing per this many seconds. */
export const TICK = 0.1;
export const MAX_WINDOW = 800;
export const FIRST_WINDOW = 10;

/** What another transfer leaves of the link: `full` packets a second, and `low` between `from` and `to`. */
export interface Path {
  full: number;
  low: number;
  from: number;
  to: number;
}
export const FIRST_PATH: Path = { full: 4000, low: 2000, from: 25, to: 40 };

/** A path the reader hasn't seen: three to five hundred packets, squeezed for 10 to 20 seconds. */
export function newPath(random: () => number = Math.random): Path {
  const pick = (from: number, to: number, step: number) => from + step * Math.floor(random() * ((to - from) / step + 1));
  const full = pick(3000, 5000, 200);
  const from = pick(15, 30, 1);
  return { full, low: (full * pick(4, 6, 1)) / 10, from, to: from + pick(10, 20, 1) };
}

/** Packets a second the link gives this sender. */
export const rate = (path: Path) => (t: number): number => (t >= path.from && t < path.to ? path.low : path.full);

export const C = 0.4;
export const BETA = 0.7;
const ALPHA = (3 * (1 - BETA)) / (1 + BETA);

export interface Point {
  window: number;
  /** Mean round trip of the ACKs in this tick, in seconds. */
  trip: number;
  lost: number;
  acked: number;
}

export class Sender {
  now = 0;
  window = FIRST_WINDOW;
  /** Where the hand wants the window. It gets there by one packet per ACK, as in slow start. */
  aim = FIRST_WINDOW;
  points: Point[] = [];
  sent = 0;
  acked = 0;
  lost = 0;
  waited = 0;
  driver: Driver;
  link: (t: number) => number;
  queue: number;
  /** Tests only: loses every nth packet, whatever the queue. */
  every: number;

  private slow = Infinity; // ssthresh
  private out = 0; // packets sent and not yet reported or given up
  private free = 0; // when the link is idle again
  private leaves: number[] = []; // delivered packets: when each leaves the link
  private ids: number[] = [];
  private times: number[] = [];
  private head = 0; // next packet to be acknowledged
  private gone = 0; // next packet to leave the queue
  private dropped: number[] = []; // not yet noticed
  private until = -1; // packets sent up to here belong to the last round of losses
  private top = 0;
  private start = -1;
  private k = 0;
  private friendly = 0;
  private tick = { sum: 0, n: 0, lost: 0 };

  constructor(driver: Driver, link = rate(FIRST_PATH), queue = QUEUE, every = 0) {
    this.driver = driver;
    this.link = link;
    this.queue = queue;
    this.every = every;
    this.fill(0);
  }

  /** Runs the clock forward, recording a point every TICK. */
  run(to: number): this {
    while (this.points.length * TICK < to - 1e-9) {
      const end = (this.points.length + 1) * TICK;
      while (this.head < this.leaves.length && this.leaves[this.head] + TRIP <= end) this.ack();
      // Everything on the way was lost: give up on it after a while, as a timer would.
      if (this.out && this.head === this.leaves.length && end - this.now > 0.3) {
        this.dropped = [];
        this.out = 0;
        if (this.driver !== "hand") this.window = 1;
        this.now = end;
      }
      this.fill(Math.max(this.now, end - TICK));
      const { sum, n, lost } = this.tick;
      this.points.push({ window: this.window, trip: n ? sum / n : (this.points.at(-1)?.trip ?? TRIP), lost, acked: n });
      this.tick = { sum: 0, n: 0, lost: 0 };
    }
    return this;
  }

  /** Sends until `window` packets are out. */
  private fill(t: number): void {
    while (this.out < Math.floor(this.window)) {
      const id = this.sent++;
      this.out++;
      while (this.gone < this.leaves.length && this.leaves[this.gone] <= t) this.gone++;
      if (this.leaves.length - this.gone >= this.queue || (this.every && id % this.every === this.every - 1)) {
        this.dropped.push(id);
        this.lost++;
        this.tick.lost++;
        continue;
      }
      this.free = Math.max(t, this.free) + 1 / this.link(t);
      this.leaves.push(this.free);
      this.ids.push(id);
      this.times.push(t);
    }
  }

  private ack(): void {
    const t = this.leaves[this.head] + TRIP;
    const id = this.ids[this.head];
    const trip = t - this.times[this.head];
    this.head++;
    this.now = t;
    this.out--;
    this.acked++;
    this.waited += trip - TRIP;
    this.tick.sum += trip;
    this.tick.n++;
    // A packet is lost once three sent after it have been reported.
    let cut = false;
    while (this.dropped.length && this.dropped[0] <= id - 3) {
      cut ||= this.dropped[0] > this.until;
      this.dropped.shift();
      this.out--;
    }
    if (this.driver === "hand") this.window = Math.max(1, Math.min(this.aim, this.window + 1));
    else if (cut) this.shrink();
    else if (id > this.until) this.grow(t, trip);
    this.fill(t);
    if (this.head > 50_000) this.forget();
  }

  private shrink(): void {
    const w = this.window;
    if (this.driver === "reno") this.slow = Math.max(w / 2, 2);
    else {
      this.top = w < this.top ? (w * (1 + BETA)) / 2 : w;
      this.slow = Math.max(w * BETA, 2);
      this.start = -1;
    }
    this.window = this.slow;
    this.until = this.sent - 1;
  }

  private grow(t: number, trip: number): void {
    if (this.window < this.slow) this.window += 1;
    else if (this.driver === "reno") this.window += 1 / this.window;
    else {
      if (this.start < 0) {
        this.start = t;
        this.k = Math.cbrt(Math.max(0, this.top - this.window) / C);
        this.top = Math.max(this.top, this.window);
        this.friendly = this.window;
      }
      const age = t - this.start;
      this.friendly += (this.friendly >= this.top ? 1 : ALPHA) / this.window;
      if (cubic(age, this.k, this.top) < this.friendly) this.window = Math.max(this.window, this.friendly);
      else {
        const target = Math.min(Math.max(cubic(age + trip, this.k, this.top), this.window), 1.5 * this.window);
        this.window += (target - this.window) / this.window;
      }
    }
  }

  /** Drops the part of the history nothing needs any more. */
  private forget(): void {
    const n = Math.min(this.head, this.gone);
    this.leaves.splice(0, n);
    this.ids.splice(0, n);
    this.times.splice(0, n);
    this.head -= n;
    this.gone -= n;
  }
}

/** CUBIC's window, `age` seconds after a cut (RFC 9438, 4.2). */
export const cubic = (age: number, k: number, top: number): number => C * (age - k) ** 3 + top;

export interface Score {
  /** Share of what the link could have carried. */
  share: number;
  lost: number;
  /** Mean time a delivered packet waited in the queue, in seconds. */
  delay: number;
}

export function score(s: Sender): Score {
  const seconds = s.points.length * TICK;
  let could = 0;
  for (let i = 0; i < s.points.length; i++) could += s.link(i * TICK) * TICK;
  return { share: seconds ? Math.min(1, s.acked / could) : 0, lost: s.lost, delay: s.acked ? s.waited / s.acked : 0 };
}
