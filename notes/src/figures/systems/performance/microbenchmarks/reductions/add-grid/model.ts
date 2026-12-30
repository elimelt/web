// The fastest schedule for adding up an array with k sums of w elements each.
// An add takes one cycle and needs the last one into the same sum. At most
// `loads` adds start in a cycle, because each has to load its elements.

export interface Shape {
  sums: number;
  lanes: number;
  loads: number;
}

export interface Add {
  cycle: number;
  sum: number;
  /** Index of the first element it adds; it adds `lanes` of them. */
  first: number;
}

export const ELEMENTS = 32;
export const SHAPES: (Shape & { name: string })[] = [
  { name: "one scalar sum", sums: 1, lanes: 1, loads: 3 },
  { name: "eight scalar sums", sums: 8, lanes: 1, loads: 3 },
  { name: "one ymm sum", sums: 1, lanes: 4, loads: 3 },
  { name: "four ymm sums", sums: 4, lanes: 4, loads: 3 },
];

export function schedule({ sums, lanes, loads }: Shape, n: number): Add[] {
  const free = Array<number>(sums).fill(0);
  const started: number[] = [];
  const adds: Add[] = [];
  for (let i = 0; i * lanes < n; i++) {
    const sum = i % sums;
    let cycle = free[sum];
    while ((started[cycle] ?? 0) >= loads) cycle++;
    started[cycle] = (started[cycle] ?? 0) + 1;
    free[sum] = cycle + 1;
    adds.push({ cycle, sum, first: i * lanes });
  }
  return adds;
}

export const cycles = (adds: Add[]): number => Math.max(...adds.map((a) => a.cycle)) + 1;

/** How many partial sums each step of the fold leaves: 16 become 8, 4, 2, 1. */
export function fold({ sums, lanes }: Shape): number[] {
  const left: number[] = [];
  for (let n = sums * lanes; n > 1; n /= 2) left.push(n / 2);
  return left;
}

/** Elements per cycle that the chains and the loads allow. */
export const limit = ({ sums, lanes, loads }: Shape, latency = 1): number => Math.min((sums * lanes) / latency, loads * lanes);
