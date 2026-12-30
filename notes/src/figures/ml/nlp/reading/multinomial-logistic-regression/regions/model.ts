// Training on seventeen reviews by plain gradient descent, and whether there
// is anything for it to arrive at.

import { feasible } from "./lp.ts";
import { softmax, type Table } from "../softmax.ts";

export interface Review {
  good: number;
  bad: number;
  truth: number;
}

const r = (good: number, bad: number, truth: number): Review => ({ good, bad, truth });

/** Made up for this figure. Two disagree with their words: [5] and [11]. */
export const REVIEWS: Review[] = [
  r(3, 0, 0), r(4, 1, 0), r(5, 1, 0), r(4, 2, 0), r(5, 3, 0), r(0, 1, 0),
  r(0, 3, 1), r(1, 4, 1), r(0, 5, 1), r(2, 4, 1), r(1, 5, 1), r(2, 0, 1),
  r(0, 0, 2), r(1, 0, 2), r(1, 1, 2), r(2, 2, 2), r(2, 1, 2),
];

export const PENALTY = 0.5;
export const STEPS = 100000;
const TOL = 1e-6;

const x = (q: Review): number[] => [q.good, q.bad, 1];
export const size = (W: Table): number => Math.sqrt(W.flat().reduce((s, v) => s + v * v, 0));

/** Slope of the summed cross-entropy plus penalty times the squared weights, bias included. */
export function slope(W: Table, reviews: Review[], penalty: number): Table {
  const G = W.map((w) => w.map((v) => 2 * penalty * v));
  for (const q of reviews) {
    const p = softmax(W.map((w) => w[0] * q.good + w[1] * q.bad + w[2]));
    for (let k = 0; k < 3; k++) {
      const d = p[k] - (k === q.truth ? 1 : 0);
      G[k][0] += d * q.good;
      G[k][1] += d * q.bad;
      G[k][2] += d;
    }
  }
  return G;
}

export interface Run {
  W: Table;
  steps: number;
  done: boolean;
  /** Settled at a best table, rather than out of steps. */
  settled: boolean;
  /** [step, size of the weights], evenly spaced on a logarithmic axis. */
  path: Array<[number, number]>;
}

export const fresh = (): Run => ({ W: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], steps: 0, done: false, settled: false, path: [] });

const mark = (i: number): number => Math.floor(Math.log10(i) * 40);

/** Up to `most` more steps. The step size never overshoots: 1 over a bound on the curvature. */
export function advance(run: Run, reviews: Review[], penalty: number, most: number): Run {
  const eta = 1 / (reviews.reduce((s, q) => s + 0.5 * (q.good ** 2 + q.bad ** 2 + 1), 0) + 2 * penalty || 1);
  let { W, steps, done, settled } = run;
  const path = [...run.path];
  for (let i = 0; i < most && !done; i++) {
    const G = slope(W, reviews, penalty);
    if (size(G) < TOL) {
      done = settled = true;
      break;
    }
    W = W.map((w, k) => w.map((v, j) => v - eta * G[k][j]));
    steps++;
    if (steps === 1 || mark(steps) !== mark(steps - 1)) path.push([steps, size(W)]);
    if (steps === STEPS) done = true;
  }
  return { W, steps, done, settled, path };
}

export const train = (reviews: Review[], penalty: number): Run => advance(fresh(), reviews, penalty, STEPS);

/**
 * Without a penalty, is there a best table? There is none exactly when some
 * direction never lowers a right class's lead over another class on any
 * review, and raises one (Albert and Anderson 1984): a linear program.
 */
export function hasBest(reviews: Review[]): boolean {
  if (!reviews.length) return true;
  const rows: number[][] = [];
  for (const q of reviews) {
    for (let k = 0; k < 3; k++) {
      if (k === q.truth) continue;
      const row = new Array<number>(9).fill(0);
      x(q).forEach((v, j) => {
        row[q.truth * 3 + j] += v;
        row[k * 3 + j] -= v;
      });
      rows.push(row);
    }
  }
  const total = rows[0].map((_, j) => rows.reduce((s, row) => s + row[j], 0));
  return !feasible([...rows, total], [...rows.map(() => 0), 1]).ok;
}
