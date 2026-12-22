// Wide & Deep on simulated ratings, trained in the browser. No DOM access, so
// the build, the browser and the tests run the same code.
//
// Simulation. Each rating pairs a user's top genre g with a movie's genre h
// (eight genres). The probability of a like is
//
//   σ(μ + α_g + β_h + 1.6 cos(θ_g − θ_h) + δ_gh),
//
// a rank-2 taste term (users like their own genre and its neighbours on a
// circle of genres) plus three idiosyncratic pairs δ that no low-rank model
// reproduces. Five genre pairs never occur in training: all their ratings are
// held out. The remaining ratings are split 80/20 into training and held-out.
//
// Models, all trained by full-batch Adam on the training log loss:
// - wide: logistic regression on one-hot g, one-hot h and the chosen crosses
//   AND(g, h);
// - deep: genre biases plus a dot product of 2-d genre embeddings (the
//   embedding part of Wide & Deep without hidden layers), with an L2
//   penalty on the embeddings;
// - joint: the sum of both logits, trained together.
// Every rating of one genre pair has the same features, so training runs on
// per-pair counts, which gives exactly the per-rating loss.

import { mulberry32 } from "../../shared/random";

export const GENRES = ["Action", "Adventure", "Sci-Fi", "Thriller", "Horror", "Comedy", "Romance", "Drama"];
export const G = GENRES.length;
export const RATINGS = 20000;
export const DIM = 2;
export const STEPS = 400;
export const LR = 0.05;
export const L2 = 0.001;
export const DATA_SEED = 2016;
export const INIT_SEED = 11;

const MU = -0.3;
const ALPHA = [-0.2, 0.1, 0, -0.3, 0.2, 0.1, -0.1, 0.2];
const BETA = [0.1, 0.3, 0, -0.4, -0.1, 0.2, -0.2, 0];
const TASTE = 1.6;
/** Idiosyncratic pairs: [user genre, movie genre, effect on the logit]. */
export const DELTA: [number, number, number][] = [
  [4, 5, 1.6],
  [6, 1, -1.4],
  [0, 6, 1.2],
];
/** Pairs absent from training: [user genre, movie genre]. */
export const UNSEEN: [number, number][] = [
  [0, 3],
  [1, 5],
  [2, 7],
  [3, 1],
  [4, 0],
  [5, 2],
  [6, 4],
  [7, 6],
];

export const cell = (g: number, h: number): number => g * G + h;
export const isUnseen = (c: number): boolean => UNSEEN.some(([g, h]) => cell(g, h) === c);

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

export function trueLogit(g: number, h: number): number {
  const angle = (2 * Math.PI) / G;
  const d = DELTA.find(([a, b]) => a === g && b === h)?.[2] ?? 0;
  return MU + ALPHA[g] + BETA[h] + TASTE * Math.cos(angle * (g - h)) + d;
}
export const trueP = (c: number): number => sigmoid(trueLogit(Math.floor(c / G), c % G));

export interface Counts {
  /** Ratings and likes per genre pair, length G * G. */
  n: number[];
  k: number[];
}

export interface Data {
  train: Counts;
  test: Counts;
}

/**
 * Draws the simulated ratings. Per rating, three draws in order: the pair
 * (own-genre pairs three times as likely as others), the like, the split.
 */
export function simulate(seed = DATA_SEED, ratings = RATINGS): Data {
  const r = mulberry32(seed);
  const weights = Array.from({ length: G * G }, (_, c) => (Math.floor(c / G) === c % G ? 3 : 1));
  const total = weights.reduce((a, b) => a + b, 0);
  const zero = () => ({ n: new Array(G * G).fill(0), k: new Array(G * G).fill(0) });
  const train = zero();
  const test = zero();
  for (let i = 0; i < ratings; i++) {
    let u = r() * total;
    let c = 0;
    while (u >= weights[c]) u -= weights[c++];
    const like = r() < trueP(c) ? 1 : 0;
    const held = r() < 0.2;
    const into = isUnseen(c) || held ? test : train;
    into.n[c] += 1;
    into.k[c] += like;
  }
  return { train, test };
}

export type Kind = "wide" | "deep" | "joint";
export const KINDS: Kind[] = ["wide", "deep", "joint"];

export interface Params {
  w0: number;
  a: number[];
  b: number[];
  /** Cross weights by pair; only the chosen crosses are trained, the rest stay 0. */
  c: number[];
  d0: number;
  bu: number[];
  bv: number[];
  U: number[][];
  V: number[][];
}

function init(): Params {
  const r = mulberry32(INIT_SEED);
  const emb = () => Array.from({ length: G }, () => Array.from({ length: DIM }, () => r() - 0.5));
  const U = emb();
  const V = emb();
  const z = () => new Array(G).fill(0);
  return { w0: 0, a: z(), b: z(), c: new Array(G * G).fill(0), d0: 0, bu: z(), bv: z(), U, V };
}

export function logit(kind: Kind, p: Params, c: number): number {
  const g = Math.floor(c / G);
  const h = c % G;
  let z = 0;
  if (kind !== "deep") z += p.w0 + p.a[g] + p.b[h] + p.c[c];
  if (kind !== "wide") {
    let dot = 0;
    for (let j = 0; j < DIM; j++) dot += p.U[g][j] * p.V[h][j];
    z += p.d0 + p.bu[g] + p.bv[h] + dot;
  }
  return z;
}

// Parameters as one flat vector, in a fixed order, so Adam runs on arrays.
function flatten(p: Params): number[] {
  return [p.w0, ...p.a, ...p.b, ...p.c, p.d0, ...p.bu, ...p.bv, ...p.U.flat(), ...p.V.flat()];
}
function unflatten(x: number[]): Params {
  let i = 0;
  const take = (n: number) => x.slice(i, (i += n));
  const w0 = take(1)[0];
  const a = take(G);
  const b = take(G);
  const c = take(G * G);
  const d0 = take(1)[0];
  const bu = take(G);
  const bv = take(G);
  const U = Array.from({ length: G }, () => take(DIM));
  const V = Array.from({ length: G }, () => take(DIM));
  return { w0, a, b, c, d0, bu, bv, U, V };
}

/** Gradient of the mean training log loss plus L2/2 on the embeddings. */
function gradient(kind: Kind, p: Params, data: Counts, crosses: Set<number>): number[] {
  const N = data.n.reduce((s, x) => s + x, 0);
  const gr = unflatten(new Array(flatten(p).length).fill(0));
  for (let c = 0; c < G * G; c++) {
    if (!data.n[c]) continue;
    const e = (data.n[c] * sigmoid(logit(kind, p, c)) - data.k[c]) / N;
    const g = Math.floor(c / G);
    const h = c % G;
    if (kind !== "deep") {
      gr.w0 += e;
      gr.a[g] += e;
      gr.b[h] += e;
      if (crosses.has(c)) gr.c[c] += e;
    }
    if (kind !== "wide") {
      gr.d0 += e;
      gr.bu[g] += e;
      gr.bv[h] += e;
      for (let j = 0; j < DIM; j++) {
        gr.U[g][j] += e * p.V[h][j];
        gr.V[h][j] += e * p.U[g][j];
      }
    }
  }
  if (kind !== "wide") {
    for (let g = 0; g < G; g++) for (let j = 0; j < DIM; j++) {
      gr.U[g][j] += L2 * p.U[g][j];
      gr.V[g][j] += L2 * p.V[g][j];
    }
  }
  return flatten(gr);
}

export function train(kind: Kind, data: Counts, crosses: Iterable<number>, steps = STEPS): Params {
  const chosen = new Set(kind === "deep" ? [] : crosses);
  let x = flatten(init());
  const m = new Array(x.length).fill(0);
  const v = new Array(x.length).fill(0);
  const b1 = 0.9;
  const b2 = 0.999;
  for (let t = 1; t <= steps; t++) {
    const g = gradient(kind, unflatten(x), data, chosen);
    x = x.map((xi, i) => {
      m[i] = b1 * m[i] + (1 - b1) * g[i];
      v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
      const mh = m[i] / (1 - b1 ** t);
      const vh = v[i] / (1 - b2 ** t);
      return xi - (LR * mh) / (Math.sqrt(vh) + 1e-8);
    });
  }
  return unflatten(x);
}

/** Mean log loss over the ratings of the given pairs. */
export function logLoss(prob: (c: number) => number, data: Counts, cells: number[]): number {
  let loss = 0;
  let n = 0;
  for (const c of cells) {
    const p = Math.min(1 - 1e-12, Math.max(1e-12, prob(c)));
    loss -= data.k[c] * Math.log(p) + (data.n[c] - data.k[c]) * Math.log(1 - p);
    n += data.n[c];
  }
  return n ? loss / n : 0;
}

/** KL(true || model) in nats for one pair: the expected excess log loss per rating. */
export function excess(c: number, q: number): number {
  const p = trueP(c);
  return p * Math.log(p / q) + (1 - p) * Math.log((1 - p) / (1 - q));
}

export const SEEN_CELLS = Array.from({ length: G * G }, (_, c) => c).filter((c) => !isUnseen(c));
export const UNSEEN_CELLS = Array.from({ length: G * G }, (_, c) => c).filter(isUnseen);

export interface Result {
  kind: Kind;
  params: Params;
  prob: number[];
  seen: number;
  unseen: number;
}

export function fit(kind: Kind, data: Data, crosses: Iterable<number>): Result {
  const params = train(kind, data.train, crosses);
  const prob = Array.from({ length: G * G }, (_, c) => sigmoid(logit(kind, params, c)));
  const f = (c: number) => prob[c];
  return { kind, params, prob, seen: logLoss(f, data.test, SEEN_CELLS), unseen: logLoss(f, data.test, UNSEEN_CELLS) };
}

/** Held-out log loss of the true probabilities: the floor no model can beat in expectation. */
export function floor(data: Data): { seen: number; unseen: number } {
  return { seen: logLoss(trueP, data.test, SEEN_CELLS), unseen: logLoss(trueP, data.test, UNSEEN_CELLS) };
}
