// A sending host below its scheduler: a ring that the driver fills and the
// card empties, a wire, and a card that reports finished frames only now and
// then. Bulk frames are always waiting above the ring. Times are nanoseconds.
import { Dql } from "./dql.ts";

export const FRAME = 1514;
export const SMALL = 60;
export const FRAMING = 24; // preamble, checksum and gap: bytes the wire carries besides
export const SLOTS = 256;
const HOLD = 1e9; // ns without a shortage before Linux lowers its limit

export interface Setup {
  /** bits per nanosecond, so 1 is 1 Gbit/s */
  rate: number;
  /** ns from the first finished frame until the host has heard of it and refilled the ring */
  report: number;
  /** bytes allowed in the ring, or "linux" for the kernel's own search, or "ring" for no limit but the slots */
  limit: number | "linux" | "ring";
}

export interface Frame {
  start: number;
  end: number;
  small?: boolean;
}

export const airtime = (bytes: number, rate: number): number => ((bytes + FRAMING) * 8) / rate;

export class Host {
  now = 0;
  ring: { bytes: number; end: number; small: boolean }[] = [];
  wireFree = 0;
  idle = 0;
  dql: Dql;
  asked = false; // a small packet waits first in line in the scheduler
  onSend: ((f: Frame) => void) | null = null;
  extra = 0; // ns by which the next report is late
  readonly s: Setup;

  constructor(s: Setup) {
    this.s = s;
    const fixed = s.limit === "linux" ? null : s.limit === "ring" ? 1879048192 : s.limit;
    this.dql = fixed === null ? new Dql(0, HOLD) : new Dql(0, HOLD, fixed, fixed);
    if (fixed !== null) this.dql.adjLimit = fixed;
    this.fill();
  }

  /** The stack hands down frames until the limit is passed or the slots are full. */
  fill(): void {
    while (this.ring.length < SLOTS && this.dql.avail >= 0) {
      const small = this.asked;
      this.asked = false;
      const bytes = small ? SMALL : FRAME;
      const start = Math.max(this.now, this.wireFree);
      this.idle += start - this.wireFree;
      const end = start + airtime(bytes, this.s.rate);
      this.wireFree = end;
      this.ring.push({ bytes, end, small });
      this.onSend?.({ start, end, small });
      this.dql.queued(bytes);
    }
  }

  /** The link or the card's reporting changes while frames are on their way. */
  change(to: { rate: number; report: number }): void {
    this.s.rate = to.rate;
    this.s.report = to.report;
  }

  /** Runs to the next report: frees what has left the wire, then refills. */
  step(): void {
    this.now = this.ring[0].end + this.s.report + this.extra;
    this.extra = 0;
    let n = 0;
    let bytes = 0;
    while (n < this.ring.length && this.ring[n].end <= this.now) bytes += this.ring[n++].bytes;
    this.ring.splice(0, n);
    this.dql.completed(bytes, this.now);
    this.fill();
  }

  run(until: number): void {
    while (this.now < until) this.step();
  }

  get inRing(): number {
    return this.dql.numQueued - this.dql.numCompleted;
  }
}

export type Limit = Setup["limit"];
export interface State {
  rate: number;
  report: number;
  limit: Limit;
  /** the link and the reports to which Linux's limit had settled before these */
  from?: { rate: number; report: number };
}
export const START: State = { rate: 1, report: 50e3, limit: "ring" };
export const RATES = [0.1, 1, 10];
export const REPORTS = [20e3, 50e3, 100e3, 200e3];
/** The strip of wire that is drawn, in ns from the moment the small packet asks. */
export const WINDOW = 500e3;

// The slider: steps on a logarithmic scale from one frame to a full ring.
export const STEPS = 36;
const round = (x: number, unit: number): number => Math.round(x / unit) * unit;
export function bytesAt(step: number): Limit {
  if (step >= STEPS) return "ring";
  const x = FRAME * SLOTS ** (Math.max(0, step) / STEPS);
  return step <= 0 ? FRAME : x < 1e4 ? round(x, 500) : x < 1e5 ? round(x, 1e3) : round(x, 1e4);
}
export const stepOf = (bytes: number): number =>
  Math.min(STEPS, Math.max(0, Math.round((STEPS * Math.log(bytes / FRAME)) / Math.log(SLOTS))));

export interface Result {
  /** what the wire carries in the window, times counted from the small packet's asking */
  frames: Frame[];
  /** ns from asking until the small packet's last bit is out */
  wait: number;
  /** ns of that before the packet got into the ring */
  above: number;
  /** frames before it in the ring once it is in */
  ahead: number;
  /** share of the time in which the wire carries nothing */
  idle: number;
  /** the limit in force, in bytes; the full ring where there is none */
  limit: number;
  /** the values Linux tried on its way there, with the time of each */
  path: Step[];
  /** the limit from which it set out */
  began: number;
}
interface Step {
  at: number;
  limit: number;
}

/** Runs until Linux's limit has settled, and returns the values it took. */
export function settle(h: Host): Step[] {
  const path: Step[] = [];
  const start = h.now;
  let skipped = 0;
  const go = (): void => {
    for (let i = 0; i < 80; i++) {
      const was = h.dql.limit;
      h.step();
      if (h.dql.limit !== was) path.push({ at: h.now - start + skipped, limit: h.dql.limit });
    }
  };
  go();
  // The limit falls only when a second has gone by without a shortage. In
  // between every report is like the last, so those seconds are skipped.
  // Two in a row that change nothing but a frame, tried and taken back, are the end.
  let known = path.length;
  let was = h.dql.limit;
  for (let quiet = 0; quiet < 2; ) {
    h.dql.slackStart -= HOLD;
    skipped += HOLD;
    go();
    if (h.dql.limit > was - 2 * FRAME) quiet++;
    else {
      quiet = 0;
      known = path.length;
      was = h.dql.limit;
    }
  }
  path.length = known;
  return path;
}

export function result(s: State): Result {
  const h = new Host({ rate: s.rate, report: s.report, limit: s.limit });
  let path: Step[] = [];
  let began = 0;
  if (s.limit === "linux") {
    if (s.from) {
      h.change(s.from);
      settle(h);
      began = h.dql.limit;
      h.change(s);
    }
    path = settle(h);
  }
  for (let i = 0; i < 60; i++) h.step();
  const from = h.wireFree;
  const idle = h.idle;
  for (let i = 0; i < 400; i++) h.step();
  const share = (h.idle - idle) / (h.wireFree - from);
  const limit = s.limit === "linux" ? h.dql.limit : s.limit === "ring" ? SLOTS * FRAME : s.limit;

  // The small packet asks right after a refill, first in line for the next one.
  const t0 = h.now;
  const frames: Frame[] = h.ring.map((f) => ({ start: f.end - airtime(f.bytes, s.rate) - t0, end: f.end - t0, small: false }));
  let wait = 0;
  let above = 0;
  let ahead = 0;
  h.onSend = (f) => {
    frames.push({ start: f.start - t0, end: f.end - t0, small: f.small });
    if (f.small) {
      wait = f.end - t0;
      above = h.now - t0;
      ahead = h.ring.length - 1;
    }
  };
  h.asked = true;
  while (!wait || h.wireFree - t0 < WINDOW) h.step();
  return { frames: frames.filter((f) => f.start < WINDOW), wait, above, ahead, idle: share, limit, path, began };
}

/** What a <Try do="..."> names: "limit=12000", "limit=linux", "rate=10 limit=ring" ... */
export function state(words: string): State {
  const s = { ...START };
  for (const [, key, value] of words.matchAll(/(\w+)=(\S+)/g)) {
    if (key === "limit") s.limit = value === "linux" || value === "ring" ? value : Number(value);
    if (key === "rate") s.rate = Number(value);
    if (key === "report") s.report = Number(value) * 1e3;
  }
  const before = /was=(\d+)/.exec(words); // Linux had settled for reports after that many µs
  if (before) s.from = { rate: s.rate, report: Number(before[1]) * 1e3 };
  return s;
}
