// The same gradients summed by a ring and through one server, on one clock.
// `run` moves real numbers chunk by chunk with the indexing of
// allreduce_bench.py; `at` reads off the state at any moment, with every
// message in a step sharing the ports it uses.
// Time is in units of M/B: the time one port needs for one whole buffer.

export type Algo = "ring" | "ps";
export interface Transfer { from: number; to: number; chunks: number[]; op: "add" | "copy" }
export interface Step {
  /** The state before the step: value and set of workers summed, per worker and chunk. */
  value: number[][];
  mask: number[][];
  transfers: Transfer[];
  start: number;
  time: number;
}

export const WORKERS = [2, 3, 4, 5, 6];
export const MOST = WORKERS[WORKERS.length - 1];
/** One buffer of 64 MiB on a 1 Gb/s port, in seconds: the setting that was measured. */
export const SECONDS = (64 * 2 ** 20) / 125e6;

/** Worker w's own number for chunk c. */
export const initial = (w: number, c: number): number => 1 + ((5 * w + 3 * c + w * c) % 9);

const mod = (a: number, n: number): number => ((a % n) + n) % n;

export function schedule(algo: Algo, n: number): Transfer[][] {
  const ranks = Array.from({ length: n }, (_, i) => i);
  if (algo === "ps") {
    return [
      ranks.slice(1).map((w) => ({ from: w, to: 0, chunks: ranks, op: "add" as const })),
      ranks.slice(1).map((w) => ({ from: 0, to: w, chunks: ranks, op: "copy" as const })),
    ];
  }
  const steps: Transfer[][] = [];
  for (let s = 0; s < n - 1; s++) steps.push(ranks.map((r) => ({ from: r, to: (r + 1) % n, chunks: [mod(r - s, n)], op: "add" as const })));
  for (let s = 0; s < n - 1; s++) steps.push(ranks.map((r) => ({ from: r, to: (r + 1) % n, chunks: [mod(r + 1 - s, n)], op: "copy" as const })));
  return steps;
}

/** Every step, and a last one without transfers that holds the result. */
export function run(algo: Algo, n: number): Step[] {
  let value = Array.from({ length: n }, (_, w) => Array.from({ length: n }, (_, c) => initial(w, c)));
  let mask = Array.from({ length: n }, (_, w) => Array.from({ length: n }, () => 1 << w));
  const out: Step[] = [];
  let start = 0;
  for (const transfers of schedule(algo, n)) {
    const sent = new Array<number>(n).fill(0);
    const got = new Array<number>(n).fill(0);
    const v = value.map((row) => [...row]);
    const m = mask.map((row) => [...row]);
    for (const { from, to, chunks, op } of transfers) {
      sent[from] += chunks.length;
      got[to] += chunks.length;
      for (const c of chunks) {
        if (op === "add") {
          if (m[to][c] & mask[from][c]) throw new Error("a gradient would be counted twice");
          v[to][c] += value[from][c];
          m[to][c] |= mask[from][c];
        } else {
          v[to][c] = value[from][c];
          m[to][c] = mask[from][c];
        }
      }
    }
    // The step lasts until its busiest port has moved its bytes.
    const time = Math.max(...sent, ...got) / n;
    out.push({ value, mask, transfers, start, time });
    start += time;
    value = v;
    mask = m;
  }
  out.push({ value, mask, transfers: [], start, time: 0 });
  return out;
}

export const total = (algo: Algo, n: number): number => run(algo, n).at(-1)!.start;

export interface Moment {
  /** Share of the full sum held, per worker and chunk; 1 is the finished sum. */
  level: number[][];
  /** Buffers received and sent by each port so far. */
  got: number[];
  sent: number[];
  done: boolean;
}

const bits = (m: number): number => m.toString(2).replaceAll("0", "").length;

export function at(algo: Algo, n: number, t: number): Moment {
  const steps = run(algo, n);
  const got = new Array<number>(n).fill(0);
  const sent = new Array<number>(n).fill(0);
  let level: number[][] = [];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    if (i && t < step.start - 1e-9) break;
    level = step.mask.map((row) => row.map((m) => bits(m) / n));
    const p = step.time ? Math.min(1, Math.max(0, (t - step.start) / step.time)) : 0;
    for (const { from, to, chunks } of step.transfers) {
      got[to] += (p * chunks.length) / n;
      sent[from] += (p * chunks.length) / n;
      // A message's chunks travel one after another.
      chunks.forEach((c, k) => {
        const end = bits(steps[i + 1].mask[to][c]) / n;
        const here = bits(step.mask[to][c]) / n;
        level[to][c] = here + (end - here) * Math.min(1, Math.max(0, p * chunks.length - k));
      });
    }
  }
  return { level, got, sent, done: t >= steps.at(-1)!.start - 1e-9 };
}
