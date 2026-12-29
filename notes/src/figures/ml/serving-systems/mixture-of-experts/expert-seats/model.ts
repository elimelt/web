// 64 experts on eight GPUs, eight to each. A batch of 4,096 tokens has chosen
// its experts; a GPU works in proportion to the tokens its experts got, and
// the layer ends when the busiest GPU does.

import tokens from "./tokens.json" with { type: "json" };

export type Batch = keyof typeof tokens;
export const BATCHES: { id: Batch; label: string }[] = [
  { id: "posts", label: "blog posts" },
  { id: "more", label: "other blog posts" },
  { id: "code", label: "Go code" },
  { id: "shakespeare", label: "Shakespeare" },
  { id: "math", label: "maths notes" },
];
export const TOKENS: Record<Batch, number[]> = tokens;
export const GPUS = 8;
export const EACH = 8;
export const MEAN = 4096 / GPUS;

/** Experts on each GPU, drawn from the floor up. */
export type Seats = number[][];

/** Heaviest at the bottom, so that small experts are within reach at the top. */
export const settle = (experts: number[], batch: Batch): number[] => [...experts].sort((a, b) => TOKENS[batch][b] - TOKENS[batch][a] || a - b);

export const inOrder = (batch: Batch): Seats => Array.from({ length: GPUS }, (_, g) => settle(Array.from({ length: EACH }, (_, i) => g * EACH + i), batch));

export const loads = (seats: Seats, batch: Batch): number[] => seats.map((s) => s.reduce((t, e) => t + TOKENS[batch][e], 0));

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
export function score(seats: Seats, batch: Batch): { ratio: number; waiting: number } {
  const ratio = Math.max(...loads(seats, batch)) / MEAN;
  return { ratio, waiting: 1 - 1 / ratio };
}
