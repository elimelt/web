// One decision of a disk: the arm is at a track at some moment, and some reads
// are waiting. Where can the arm be, and which sector does it catch first?
// Tracks and angles run from 0 to 1. Times are milliseconds. Same drive as
// io-experiments/disk_orders.py: 7,200 RPM, 9 ms average seek, no transfer time.
export const TURN = 60000 / 7200;
export const TURNS = 4;
export const SPAN = TURN * TURNS;

export interface Read { track: number; angle: number }
export interface Arm { t: number; track: number }
export interface Served { read: number; seek: number; wait: number; total: number }

export const seek = (a: number, b: number): number => (a === b ? 0 : 1 + 15 * Math.sqrt(Math.abs(a - b)));

const turnFrom = (t: number, angle: number): number => ((((angle - t / TURN) % 1) + 1) % 1) * TURN;

export function serve(arm: Arm, reads: Read[], i: number): Served {
  const s = seek(arm.track, reads[i].track);
  const wait = turnFrom(arm.t + s, reads[i].angle);
  return { read: i, seek: s, wait, total: s + wait };
}

const best = (n: number, cost: (i: number) => number): number => {
  let b = 0;
  for (let i = 1; i < n; i++) if (cost(i) < cost(b)) b = i;
  return b;
};

export const nearest = (arm: Arm, reads: Read[]): Served =>
  serve(arm, reads, best(reads.length, (i) => Math.abs(reads[i].track - arm.track)));

export const soonest = (arm: Arm, reads: Read[]): Served =>
  serve(arm, reads, best(reads.length, (i) => serve(arm, reads, i).total));

/** The first `n` of a fixed made-up set. Eight are spread out by hand; the rest are drawn from a small generator. */
export function waiting(n: number): Read[] {
  const reads: Read[] = [
    { track: 0.32, angle: 0.65 },
    { track: 0.46, angle: 0.99 },
    { track: 0.69, angle: 0.05 },
    { track: 0.08, angle: 0.79 },
    { track: 0.84, angle: 0.37 },
    { track: 0.19, angle: 0.59 },
    { track: 0.56, angle: 0.15 },
    { track: 0.91, angle: 0.57 },
  ];
  let x = 113;
  const next = () => (x = (x * 48271) % 2147483647) / 2147483647;
  while (reads.length < n) reads.push({ track: 0.02 + 0.96 * next(), angle: next() });
  return reads.slice(0, n);
}

export interface State { arm: Arm; depth: number }
export const DEPTHS = [1, 8, 64];
export const START: State = { arm: { t: 2, track: 0.36 }, depth: 8 };

const within = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** The arm becomes free somewhere in the first turn. Every later turn looks the same. */
export const place = (t: number, track: number): Arm => ({ t: within(t, 0, TURN), track: within(track, 0, 1) });

/** "t1.3 h0.36 n8", any part left out as at the start. */
export function parse(words: string): State {
  const s: State = { arm: { ...START.arm }, depth: START.depth };
  for (const w of words.split(' ')) {
    const x = Number(w.slice(1));
    if (!w || !Number.isFinite(x)) continue;
    if (w[0] === 't') s.arm = place(x, s.arm.track);
    if (w[0] === 'h') s.arm = place(s.arm.t, x);
    if (w[0] === 'n' && DEPTHS.includes(x)) s.depth = x;
  }
  return s;
}
