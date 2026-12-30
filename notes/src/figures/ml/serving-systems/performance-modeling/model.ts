// The floors that the three figures draw, and the recorded runs beside them.
// floor.py in the note's folder has the same formulas; model.test.ts holds the
// two together. Rates are per second: FLOP and bytes.

import summary from "../../../../../content/ml/serving-systems/performance-modeling/roofline-summary.json" with { type: "json" };

export interface Machine { peak: number; bandwidth: number }
export interface Run { rows: number; ms: number; low: number; high: number }

/** Four threads, FP32, and the bandwidth of a loop that only reads. Measured. */
export const XEON: Machine = { peak: 888.48e9, bandwidth: 50.81e9 };
/** Dense BF16 and HBM3, from NVIDIA's page. */
export const H100: Machine = { peak: 989e12, bandwidth: 3.35e12 };
export const XEON_N = 16384;
export const LLAMA_N = 8192;

/** rows x n times n x n, in numbers of `size` bytes. */
export const flops = (rows: number, n: number): number => 2 * rows * n * n;
export const moved = (rows: number, n: number, size: number): number => size * (n * n + 2 * rows * n);
export const intensity = (rows: number, n: number, size: number): number => flops(rows, n) / moved(rows, n, size);
export const floor = (rows: number, n: number, size: number, m: Machine): number => Math.max(flops(rows, n) / m.peak, moved(rows, n, size) / m.bandwidth);
export const ridgeRows = (n: number, size: number, m: Machine): number => (size * n) / ((2 * n * m.bandwidth) / m.peak - 2 * size);

const runs = (name: "openblas" | "skinny"): Run[] =>
  summary.threads["4"].gemm[name].map((p) => {
    const ms = (rate: number) => flops(p.M, XEON_N) / rate / 1e6;
    return { rows: p.M, ms: ms(p.median), low: ms(p.max), high: ms(p.min) };
  });
export const NUMPY = runs("openblas");
export const HAND = runs("skinny");

/** One NanoFlow iteration of Llama 2 70B on eight A100s, in seconds. */
export const GPUS = 8;
export const LINKS = { nvlink: 300e9, card: 25e9 };
export type Link = keyof typeof LINKS;
export interface Step { memory: number; compute: number; network: number }
export const step = (tokens: number, link: Link): Step => ({
  memory: 80e9 / 2e12,
  compute: (2 * tokens * 70e9) / (GPUS * 280e12),
  network: (4 * (GPUS - 1) * tokens * 8192 * 2 * 80) / (GPUS * LINKS[link]),
});
export const longest = (s: Step): keyof Step => (Object.keys(s) as (keyof Step)[]).reduce((a, b) => (s[b] > s[a] ? b : a));
