// Ring AllReduce and parameter-server AllReduce on N workers, step by step,
// with the chunk indexing of allreduce_bench.py (the note's harness). Each
// worker's buffer is N chunks; a cell holds one chunk's running sum and the
// set of workers whose values it already contains. Nothing here touches the
// DOM, so render.ts, client.ts and the tests share it.

import summaryJson from "../../../../../../content/ml/training-systems/distributed-training-experiments/summary.json";

export type Algo = "ring" | "ps";
export type Phase = "start" | "reduce-scatter" | "all-gather" | "reduce" | "broadcast";

export interface Cell {
  value: number;
  /** Bit w is set when worker w's value is included in the sum. */
  mask: number;
}

export interface Transfer {
  from: number;
  to: number;
  /** Chunk indices carried by this message. */
  chunks: number[];
  /** "add": the receiver sums the chunk into its own; "copy": it overwrites. */
  op: "add" | "copy";
}

export interface Step {
  phase: Phase;
  transfers: Transfer[];
  grid: Cell[][];
  /** Cumulative chunks sent and received by each worker's NIC. */
  sent: number[];
  recv: number[];
  /** Cumulative bandwidth-model time in units of M/B (M buffer bytes, B NIC bandwidth each way). */
  time: number;
}

export const WORKERS = [2, 3, 4, 5, 6];
export const ALGOS: Algo[] = ["ring", "ps"];
export const LABELS: Record<Algo, string> = { ring: "Ring", ps: "Parameter server" };

/** Worker w's own value for chunk c: a small integer from 1 to 9. */
export const initial = (w: number, c: number): number => 1 + ((5 * w + 3 * c + w * c) % 9);

export const nKey = (v: unknown): number => {
  const n = Number(v);
  return WORKERS.includes(n) ? n : 4;
};
export const algoKey = (v: unknown): Algo => (v === "ps" ? "ps" : "ring");

const mod = (a: number, n: number): number => ((a % n) + n) % n;

function ringTransfers(n: number, phase: "reduce-scatter" | "all-gather", s: number): Transfer[] {
  const out: Transfer[] = [];
  for (let r = 0; r < n; r++) {
    const c = phase === "reduce-scatter" ? mod(r - s, n) : mod(r + 1 - s, n);
    out.push({ from: r, to: (r + 1) % n, chunks: [c], op: phase === "reduce-scatter" ? "add" : "copy" });
  }
  return out;
}

function psTransfers(n: number, phase: "reduce" | "broadcast"): Transfer[] {
  const all = Array.from({ length: n }, (_, c) => c);
  const out: Transfer[] = [];
  for (let w = 1; w < n; w++) {
    out.push(phase === "reduce" ? { from: w, to: 0, chunks: all, op: "add" } : { from: 0, to: w, chunks: all, op: "copy" });
  }
  return out;
}

/** The schedule: which messages go in each step, without the data. */
export function schedule(algo: Algo, n: number): { phase: Phase; transfers: Transfer[] }[] {
  if (algo === "ps") {
    return [
      { phase: "reduce", transfers: psTransfers(n, "reduce") },
      { phase: "broadcast", transfers: psTransfers(n, "broadcast") },
    ];
  }
  const steps: { phase: Phase; transfers: Transfer[] }[] = [];
  for (let s = 0; s < n - 1; s++) steps.push({ phase: "reduce-scatter", transfers: ringTransfers(n, "reduce-scatter", s) });
  for (let s = 0; s < n - 1; s++) steps.push({ phase: "all-gather", transfers: ringTransfers(n, "all-gather", s) });
  return steps;
}

/** Every state from the start (index 0) to the finished AllReduce. */
export function run(algo: Algo, n: number): Step[] {
  let grid: Cell[][] = Array.from({ length: n }, (_, w) => Array.from({ length: n }, (_, c) => ({ value: initial(w, c), mask: 1 << w })));
  const sent = new Array<number>(n).fill(0);
  const recv = new Array<number>(n).fill(0);
  let time = 0;
  const steps: Step[] = [{ phase: "start", transfers: [], grid, sent: [...sent], recv: [...recv], time }];
  for (const { phase, transfers } of schedule(algo, n)) {
    // Every message in a step is sent from the state before the step.
    const before = grid;
    grid = before.map((row) => row.map((cell) => ({ ...cell })));
    const stepOut = new Array<number>(n).fill(0);
    const stepIn = new Array<number>(n).fill(0);
    for (const t of transfers) {
      for (const c of t.chunks) {
        const src = before[t.from][c];
        const dst = grid[t.to][c];
        if (t.op === "add") {
          if (dst.mask & src.mask) throw new Error("a contribution would be counted twice");
          dst.value += src.value;
          dst.mask |= src.mask;
        } else {
          dst.value = src.value;
          dst.mask = src.mask;
        }
      }
      stepOut[t.from] += t.chunks.length;
      stepIn[t.to] += t.chunks.length;
    }
    for (let w = 0; w < n; w++) {
      sent[w] += stepOut[w];
      recv[w] += stepIn[w];
    }
    // A step lasts until its busiest NIC has moved its bytes; a chunk is M/N.
    time += Math.max(...stepOut, ...stepIn) / n;
    steps.push({ phase, transfers, grid, sent: [...sent], recv: [...recv], time });
  }
  return steps;
}

export const full = (n: number): number => (1 << n) - 1;
export const columnSum = (n: number, c: number): number => {
  let s = 0;
  for (let w = 0; w < n; w++) s += initial(w, c);
  return s;
};

/** Closed forms of the bandwidth model, in units of M/B. */
export const modelTime = (algo: Algo, n: number): number => (algo === "ring" ? (2 * (n - 1)) / n : 2 * (n - 1));

export interface Measured {
  n: number;
  rate: number;
  algo: Algo;
  bytes: number;
  runs: number;
  median: number;
  min: number;
  max: number;
}

export const MEASURED = summaryJson as Measured[];
/** The NIC rate of the paced runs, bytes per second each way. */
export const RATE = 125e6;
/** The message size the figure quotes. */
export const BIG = 64 * 1024 * 1024;

export function measured(algo: Algo, n: number, bytes = BIG, rate = RATE): Measured | undefined {
  return MEASURED.find((m) => m.algo === algo && m.n === n && m.bytes === bytes && m.rate === rate);
}
