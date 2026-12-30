// 64 experts on eight GPUs, eight to each. Tokens have picked their experts, and
// a GPU runs its experts one after the other. The layer ends when the busiest GPU does.

import tokens from "./tokens.json" with { type: "json" };

export type Batch = keyof typeof tokens;
export const BATCHES: { id: Batch; label: string }[] = [
  { id: "posts", label: "blog posts" },
  { id: "more", label: "other blog posts" },
  { id: "code", label: "Go code" },
  { id: "shakespeare", label: "Shakespeare" },
  { id: "math", label: "maths notes" },
];
/** Tokens per expert in a recording of about 3,700 tokens. A batch of any size picks in these proportions. */
export const TOKENS: Record<Batch, number[]> = tokens;
export const GPUS = 8;
export const EACH = 8;

/** Tokens that each GPU brings to the batch: prompts being read, or one new token for each of 256 answers. */
export type Size = "prompts" | "answers";
export const SIZES: { id: Size; label: string; tokens: number }[] = [
  { id: "prompts", label: "16,384 tokens of prompts", tokens: 16384 },
  { id: "answers", label: "256 tokens, one for each answer", tokens: 256 },
];
const total = (batch: Batch): number => TOKENS[batch].reduce((t, n) => t + n, 0);
export const share = (e: number, batch: Batch): number => TOKENS[batch][e] / total(batch);

// An expert as large as DeepSeek-V3's, on an H100 at peak rates, in microseconds.
const WEIGHTS = 3 * 7168 * 2048;
export const READ = (WEIGHTS / 3.35e12) * 1e6;
export const TOKEN = ((2 * WEIGHTS) / 1979e12) * 1e6;

/** Weights are read while the arithmetic runs, so the longer of the two counts. An expert nobody picked isn't read. */
export function time(e: number, batch: Batch, size: Size): number {
  const n = share(e, batch) * GPUS * SIZES.find((s) => s.id === size)!.tokens;
  return n > 0 ? Math.max(READ, TOKEN * n) : 0;
}

/** Experts on each GPU, drawn from the floor up. */
export type Seats = number[][];

/** Heaviest at the bottom, so that small experts are within reach at the top. */
export const settle = (experts: number[], batch: Batch): number[] => [...experts].sort((a, b) => TOKENS[batch][b] - TOKENS[batch][a] || a - b);

export const inOrder = (batch: Batch): Seats => Array.from({ length: GPUS }, (_, g) => settle(Array.from({ length: EACH }, (_, i) => g * EACH + i), batch));

/** Microseconds of work on each GPU. */
export const loads = (seats: Seats, batch: Batch, size: Size): number[] => seats.map((s) => s.reduce((t, e) => t + time(e, batch, size), 0));

export const gpuOf = (seats: Seats, expert: number): number => seats.findIndex((s) => s.includes(expert));

/** Two experts change places. On the same GPU nothing happens. */
export function trade(seats: Seats, a: number, b: number, batch: Batch): Seats {
  const [ga, gb] = [gpuOf(seats, a), gpuOf(seats, b)];
  if (ga === gb) return seats;
  return seats.map((s, g) => (g === ga ? settle(s.map((e) => (e === a ? b : e)), batch) : g === gb ? settle(s.map((e) => (e === b ? a : e)), batch) : s));
}

/** DeepSeek's rule: heaviest expert first, each onto the lightest GPU that still has room. */
export function balance(batch: Batch): Seats {
  const seats: Seats = Array.from({ length: GPUS }, () => []);
  const total = seats.map(() => 0);
  for (const e of settle(TOKENS[batch].map((_, i) => i), batch)) {
    let to = -1;
    for (let g = 0; g < GPUS; g++) if (seats[g].length < EACH && (to < 0 || total[g] < total[to])) to = g;
    seats[to].push(e);
    total[to] += TOKENS[batch][e];
  }
  return seats;
}

/** Busiest GPU over the mean, and the share of all eight GPUs' time spent waiting for it. */
export function score(seats: Seats, batch: Batch, size: Size): { ratio: number; waiting: number; mean: number } {
  const load = loads(seats, batch, size);
  const mean = load.reduce((t, x) => t + x, 0) / GPUS;
  const ratio = Math.max(...load) / mean;
  return { ratio, waiting: 1 - 1 / ratio, mean };
}
