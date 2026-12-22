// The calibration-bend figure's model. The recorded data are histograms of
// out-of-fold click predictions from the Facebook note's Open Bandit
// replication (predicting-clicks-on-ads-at-facebook-experiments, run.py
// sample): per 0.05-wide bin of the predicted log-odds, the number of
// impressions and of clicks. The reader edits a map from the model's
// predicted probability p to a reported probability q, drawn as a piecewise
// linear curve in log-odds through draggable control points. Every metric is
// computed from the bins, each impression taking its bin's central value.

export const BIN = 0.05;
/** Control points' positions on the model's log-odds axis. */
export const XS = [-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3];
export const Z_MIN = -7.5;
export const Z_MAX = 3.5;

export const sigmoid = (z: number): number => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
export const logit = (p: number): number => Math.log(p / (1 - p));

export interface RawHist {
  w: number;
  seed: number;
  lo: number;
  n: number[];
  k: number[];
}

export interface Bins {
  /** Central predicted log-odds of each non-empty bin, increasing. */
  z: number[];
  n: number[];
  k: number[];
}

export function toBins(h: RawHist, bin = BIN): Bins {
  const out: Bins = { z: [], n: [], k: [] };
  h.n.forEach((n, j) => {
    if (n <= 0) return;
    out.z.push((h.lo + j + 0.5) * bin);
    out.n.push(n);
    out.k.push(h.k[j]);
  });
  return out;
}

export interface Curve {
  xs: number[];
  ys: number[];
}

/** The map in log-odds: linear between control points, extended linearly past the ends. */
export function applyLogit(c: Curve, z: number): number {
  const { xs, ys } = c;
  const last = xs.length - 1;
  let j = 0;
  if (z >= xs[last]) j = last - 1;
  else while (j < last - 1 && z > xs[j + 1]) j += 1;
  const t = (z - xs[j]) / (xs[j + 1] - xs[j]);
  return ys[j] + t * (ys[j + 1] - ys[j]);
}

export const apply = (c: Curve, z: number): number => sigmoid(applyLogit(c, z));

export const identity = (): Curve => ({ xs: [...XS], ys: [...XS] });
/** Negative-downsampling recalibration q = p / (p + (1 - p) / w): a shift of the log-odds by log w. */
export const recalibration = (w: number): Curve => ({ xs: [...XS], ys: XS.map((x) => x + Math.log(w)) });

/** True when the map never decreases. */
export const monotone = (c: Curve): boolean => c.ys.every((y, j) => j === 0 || y >= c.ys[j - 1]);

/** Control-point intervals [x_j, x_j+1] where the map decreases. */
export const decreasing = (c: Curve): number[] => c.ys.flatMap((y, j) => (j > 0 && y < c.ys[j - 1] ? [j - 1] : []));

export interface Metrics {
  /** Normalized entropy: log loss over the entropy of the empirical CTR. */
  ne: number;
  /** Mean reported probability over the empirical CTR. */
  cal: number;
  auc: number;
}

/** AUC of scores over binned impressions: pairs of a click and a non-click, ties counted one half. */
export function auc(n: number[], k: number[], score: number[]): number {
  const order = score.map((s, j) => j).sort((a, b) => score[a] - score[b]);
  let negBelow = 0;
  let wins = 0;
  let i = 0;
  while (i < order.length) {
    let j = i;
    let pos = 0;
    let neg = 0;
    while (j < order.length && score[order[j]] === score[order[i]]) {
      pos += k[order[j]];
      neg += n[order[j]] - k[order[j]];
      j += 1;
    }
    wins += pos * negBelow + 0.5 * pos * neg;
    negBelow += neg;
    i = j;
  }
  const P = k.reduce((a, b) => a + b, 0);
  const N = n.reduce((a, b) => a + b, 0) - P;
  return P && N ? wins / (P * N) : 0.5;
}

export function metrics(b: Bins, q: number[]): Metrics {
  let N = 0;
  let K = 0;
  let loss = 0;
  let sumQ = 0;
  b.n.forEach((n, j) => {
    const k = b.k[j];
    const p = Math.min(1 - 1e-12, Math.max(1e-12, q[j]));
    loss -= k * Math.log(p) + (n - k) * Math.log(1 - p);
    sumQ += n * q[j];
    N += n;
    K += k;
  });
  const ctr = K / N;
  const h = -(ctr * Math.log(ctr) + (1 - ctr) * Math.log(1 - ctr));
  return { ne: loss / N / h, cal: sumQ / N / ctr, auc: auc(b.n, b.k, q) };
}

export const mapped = (b: Bins, c: Curve): number[] => b.z.map((z) => apply(c, z));

/**
 * Isotonic regression of the click rate on the predicted log-odds (pool
 * adjacent violators, weighted by impressions): the nondecreasing map with
 * the smallest squared error, which also minimizes log loss among them.
 */
export function isotonic(b: Bins): number[] {
  const blocks: { sum: number; w: number; len: number }[] = [];
  b.n.forEach((n, j) => {
    blocks.push({ sum: b.k[j], w: n, len: 1 });
    while (blocks.length > 1) {
      const a = blocks[blocks.length - 2];
      const c = blocks[blocks.length - 1];
      if (a.sum / a.w <= c.sum / c.w) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + c.sum, w: a.w + c.w, len: a.len + c.len });
    }
  });
  return blocks.flatMap((bl) => new Array(bl.len).fill(bl.sum / bl.w));
}

/** Impressions and clicks per wider bin of the model's log-odds, for the reliability dots. */
export function coarse(b: Bins, width = 0.5): { z: number; n: number; k: number }[] {
  const out = new Map<number, { z: number; n: number; k: number; zn: number }>();
  b.z.forEach((z, j) => {
    const key = Math.floor(z / width);
    const g = out.get(key) ?? { z: 0, n: 0, k: 0, zn: 0 };
    g.n += b.n[j];
    g.k += b.k[j];
    g.zn += z * b.n[j];
    out.set(key, g);
  });
  return [...out.entries()].sort((a, c) => a[0] - c[0]).map(([, g]) => ({ z: g.zn / g.n, n: g.n, k: g.k }));
}
