// One CPU that receives packets and also runs the program that reads them.
// Times are in microseconds. The kernel's work always goes before the program's.

/** each: every packet interrupts. poll: interrupts are off while the kernel
    empties the card. hold: the same, and the card waits before it interrupts.
    ask: interrupts are off for as long as the program finds work. */
export type Mode = "each" | "poll" | "hold" | "ask";
export const MODES: Mode[] = ["each", "poll", "hold", "ask"];
/** What the CPU does: goes into an interrupt and out again, the kernel's work
    on a packet, that work on a packet it then throws away, the program. */
export type Doing = "interrupt" | "kernel" | "waste" | "program";
export interface Span { at: number; for: number; doing: Doing }

/** What things cost on this note's machine. The interrupt and the kernel's work
    on a packet are measured; the program's work and the time an interrupt takes
    to get through are fitted to what a program received (fit.ts). */
export const COST = { interrupt: 9.5, kernel: 0.4, program: 2.1, lag: 6.5 };
/** How long the card waits in the mode "hold". */
export const HOLD = 50;
/** Packets the program fetches at most when it polls. */
export const FETCH = 64;
/** Places for packets on the card, and in the program's socket. */
export const RING = 256;
export const SOCKET = 256;

/** A small seeded generator (mulberry32), so that every visit sees the same run. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Result {
  /** Packets that came, that the program got, that the card and the socket turned away. */
  offered: number; delivered: number; atCard: number; atSocket: number;
  interrupts: number;
  /** Shares of the CPU's time. */
  busy: Record<Doing, number>;
  /** Packets in the ring and in the socket, on average over the time. */
  ring: number; socket: number;
  /** Median time from arriving to being in the program's hands. */
  wait: number;
  /** Length of the measured part. */
  time: number;
  /** What the CPU did in the first `show` microseconds of the measured part. */
  spans: Span[];
}

export interface Options { time?: number; warm?: number; show?: number; seed?: number; cost?: typeof COST }

/** Runs `mode` at `rate` packets per second; measures `time` after `warm`. */
export function run(mode: Mode, rate: number, { time = 60000, warm = 10000, show = 0, seed = 1, cost = COST }: Options = {}): Result {
  const next = random(seed);
  const gap = 1e6 / rate;
  const end = warm + time;
  const lag = cost.lag + (mode === "hold" ? HOLD : 0);
  /** Packets waiting on the card and in the socket, by when they came. */
  const ring: number[] = [];
  const socket: number[] = [];
  const waits: number[] = [];
  const busy: Record<Doing, number> = { interrupt: 0, kernel: 0, waste: 0, program: 0 };
  const spans: Span[] = [];
  let offered = 0, delivered = 0, atCard = 0, atSocket = 0, interrupts = 0;
  let now = 0;
  let coming = -Math.log(1 - next()) * gap;
  /** When the CPU is interrupted next. */
  let due = Infinity;
  /** In the mode "ask": the program is at work and polls for itself. */
  let quiet = false;
  /** The program's work left on the packet in its hands. */
  let left = 0;
  let inRing = 0, inSocket = 0;
  const counts = (t: number) => t >= warm && t < end;

  /** Takes in what arrives up to t. */
  const arrive = (t: number) => {
    while (coming <= t) {
      if (counts(coming)) offered++;
      if (ring.length < RING) {
        ring.push(coming);
        if (due === Infinity && !quiet) due = coming + lag;
      } else if (counts(coming)) atCard++;
      coming -= Math.log(1 - next()) * gap;
    }
  };
  /** Adds up what waits from now to t, counted as it is now. */
  const waiting = (t: number) => {
    const length = Math.max(0, Math.min(t, end) - Math.max(now, warm));
    inRing += ring.length * length;
    inSocket += socket.length * length;
  };
  const spend = (doing: Doing, length: number) => {
    const from = Math.max(now, warm), to = Math.min(now + length, end);
    waiting(now + length);
    if (to > from) {
      busy[doing] += to - from;
      if (from - warm < show) {
        const at = from - warm, long = Math.min(to - warm, show) - at, last = spans.at(-1);
        if (last?.doing === doing && doing !== "interrupt" && Math.abs(last.at + last.for - at) < 1e-6) last.for += long;
        else spans.push({ at, for: long, doing });
      }
    }
    now += length;
    arrive(now);
  };
  /** The kernel's work on one packet: into the socket if there is room. */
  const take = () => {
    const came = ring.shift()!;
    const room = socket.length < SOCKET;
    if (room) socket.push(came);
    else if (counts(now)) atSocket++;
    spend(room ? "kernel" : "waste", cost.kernel);
  };

  arrive(0);
  while (now < end) {
    if (due <= now) {
      if (counts(now)) interrupts++;
      spend("interrupt", cost.interrupt);
      if (mode === "each") {
        take();
        // The next packet has interrupted by now, or will when it is heard.
        due = ring.length ? Math.max(now, ring[0] + lag) : Infinity;
      } else {
        while (ring.length) take();
        due = Infinity;
        quiet = mode === "ask";
      }
      continue;
    }
    if (quiet && !left && !socket.length) {
      for (let n = 0; n < FETCH && ring.length; n++) take();
      quiet = socket.length > 0;
    }
    if (!left && socket.length) {
      const came = socket.shift()!;
      left = cost.program;
      if (counts(now)) {
        delivered++;
        waits.push(now - came);
      }
    }
    const until = Math.min(due, coming);
    if (left) {
      const step = Math.min(left, Math.max(until - now, 0));
      left = left - step < 1e-9 ? 0 : left - step;
      spend("program", step);
    } else {
      waiting(until);
      now = until;
      arrive(now);
    }
  }
  waits.sort((a, b) => a - b);
  for (const k of Object.keys(busy) as Doing[]) busy[k] /= time;
  return { offered, delivered, atCard, atSocket, interrupts, busy, ring: inRing / time, socket: inSocket / time, wait: waits[waits.length >> 1] ?? NaN, time, spans };
}

/** The dial goes from 1,000 to a million packets a second, 20 steps to a factor of ten. */
export const STEPS = 60;
export const rateAt = (step: number): number => 1000 * 10 ** (step / 20);
export const stepAt = (rate: number): number => Math.round(20 * Math.log10(rate / 1000));

/** How long to run at a rate for steady numbers without needless work. */
export const timeFor = (rate: number): number => Math.min(Math.max(4000 * (1e6 / rate), 40000), 1e6);

const kept = new Map<string, Result>();
/** The run at a step of the dial, computed once. */
export function at(mode: Mode, step: number): Result {
  const key = `${mode} ${step}`;
  let r = kept.get(key);
  if (!r) kept.set(key, (r = run(mode, rateAt(step), { time: timeFor(rateAt(step)), warm: 20000, show: SHOWN })));
  return r;
}
/** Microseconds of the CPU drawn, in rows. */
export const ROW = 500;
export const ROWS = 8;
export const SHOWN = ROW * ROWS;
export const perSecond = (n: number, r: Result): number => (n / r.time) * 1e6;
