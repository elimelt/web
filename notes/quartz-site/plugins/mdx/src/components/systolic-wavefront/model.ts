// Cycle-by-cycle simulation of an output-stationary systolic array computing
// C = A B, register for register as the note's systolic_mac_cell: each cell
// multiplies the operands on its inputs, adds the product to its accumulator
// at the clock edge, and forwards a to the right and b downward through one
// register each. Row i of A enters the left edge i cycles late and column j
// of B enters the top j cycles late. Free of the DOM so the tests can run it.

import { mulberry32 } from "../../shared/random";

export type Matrix = number[][];

export interface Shape {
  M: number;
  N: number;
  K: number;
}

/** An operand on a wire during one cycle, with the k it belongs to; null is an empty slot. */
export interface Operand {
  v: number;
  k: number;
}

export interface Cell {
  a: Operand | null; // a_in during this cycle
  b: Operand | null; // b_in during this cycle
  acc: number; // accumulator at the start of this cycle
}

/** Small positive integers, so every product is easy to read in the figure. */
export function matrices(s: Shape, seed = 7): { A: Matrix; B: Matrix } {
  const rnd = mulberry32(seed);
  const pick = () => 1 + Math.floor(rnd() * 9);
  const A = Array.from({ length: s.M }, () => Array.from({ length: s.K }, pick));
  const B = Array.from({ length: s.K }, () => Array.from({ length: s.N }, pick));
  return { A, B };
}

/** What enters row i at the left edge in cycle t: A[i][t - i], or nothing. */
export function feedA(A: Matrix, i: number, t: number): Operand | null {
  const k = t - i;
  return k >= 0 && k < A[i].length ? { v: A[i][k], k } : null;
}

/** What enters column j at the top edge in cycle t: B[t - j][j], or nothing. */
export function feedB(B: Matrix, j: number, t: number): Operand | null {
  const k = t - j;
  return k >= 0 && k < B.length ? { v: B[k][j], k } : null;
}

/** Cycles from the first operand entering to the last accumulation: M + N + K - 2. */
export const totalCycles = (s: Shape) => s.M + s.N + s.K - 2;

/**
 * Runs the array. states[t][i][j] is cell (i, j) during cycle t for
 * t = 0 .. T - 1, and states[T] holds the accumulators after the last edge.
 */
export function simulate(A: Matrix, B: Matrix): Cell[][][] {
  const M = A.length;
  const K = B.length;
  const N = B[0].length;
  const T = totalCycles({ M, N, K });
  let aReg: (Operand | null)[][] = Array.from({ length: M }, () => Array(N).fill(null));
  let bReg: (Operand | null)[][] = Array.from({ length: M }, () => Array(N).fill(null));
  const acc = Array.from({ length: M }, () => Array(N).fill(0));
  const states: Cell[][][] = [];
  for (let t = 0; t <= T; t++) {
    const now: Cell[][] = [];
    for (let i = 0; i < M; i++) {
      now.push([]);
      for (let j = 0; j < N; j++) {
        const a = t < T ? (j === 0 ? feedA(A, i, t) : aReg[i][j - 1]) : null;
        const b = t < T ? (i === 0 ? feedB(B, j, t) : bReg[i - 1][j]) : null;
        now[i].push({ a, b, acc: acc[i][j] });
      }
    }
    states.push(now);
    // The clock edge: accumulate, then every register takes its input.
    for (let i = 0; i < M; i++)
      for (let j = 0; j < N; j++) {
        const { a, b } = now[i][j];
        if (a && b) acc[i][j] += a.v * b.v;
      }
    aReg = now.map((row) => row.map((c) => c.a));
    bReg = now.map((row) => row.map((c) => c.b));
  }
  return states;
}

/** Cells doing a multiply-accumulate in a state. */
export const busy = (state: Cell[][]) => state.flat().filter((c) => c.a && c.b).length;

export function product(A: Matrix, B: Matrix): Matrix {
  return A.map((row) => B[0].map((_, j) => row.reduce((s, a, k) => s + a * B[k][j], 0)));
}
