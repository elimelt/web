// Shares of reads that miss an acknowledged write, as counted by
// dynamo-experiments/quorums.go. The page draws them; it doesn't simulate.

export interface Curve {
  disk: string;
  down: number;
  R: number;
  W: number;
  stale: number[];
  writeP999?: number;
  readP999?: number;
}
export interface Data {
  times: { up: number[]; down: number[] };
  up: Curve[];
  down: Curve[];
}

export const N = 3;
export type Mode = "up" | "down";

/** The curves drawn together for one choice of R and W. */
export const pick = (d: Data, mode: Mode, R: number, W: number): Curve[] => d[mode].filter((c) => c.R === R && c.W === W);

/** Chance that a strict quorum of k out of N nodes can't be reached. */
export function refused(f: number, k: number): number {
  let p = 0;
  for (let up = 0; up < k; up++) p += choose(N, up) * (1 - f) ** up * f ** (N - up);
  return p;
}
const choose = (n: number, k: number): number => (k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);
