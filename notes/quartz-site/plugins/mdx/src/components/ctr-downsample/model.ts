// Model for the negative-downsampling figure, free of the DOM.
//
// The data are out-of-fold predictions of a logistic regression trained on the
// Open Bandit Dataset sample (60,000 impressions, 287 clicks), recorded as a
// histogram over logit(p) in bins of width `bin`: for each downsampling rate w
// and fold-split seed, the impressions and clicks whose prediction fell in each
// bin. Everything the figure shows (normalized entropy, calibration, AUC, the
// reliability diagram) is computed here from those counts, with each bin's
// prediction taken at its centre.

export interface RawHist {
  w: number;
  seed: number;
  /** mean training rows per fold after downsampling */
  rows: number;
  lo: number;
  n: number[];
  k: number[];
}

export interface RawData {
  bin: number;
  rates: number[];
  seeds: number[];
  hist: RawHist[];
}

/** One run: bins sorted by prediction, with the training-space probability at each bin centre. */
export interface Run {
  w: number;
  seed: number;
  rows: number;
  p: Float64Array;
  n: Float64Array;
  k: Float64Array;
  impressions: number;
  clicks: number;
}

export interface CtrData {
  rates: number[];
  seeds: number[];
  runs: Map<string, Run>;
}

export interface Metrics {
  ne: number;
  cal: number;
  auc: number;
}

export interface Group {
  impressions: number;
  clicks: number;
  predicted: number;
  observed: number;
  lo: number;
  hi: number;
}

export interface Settings {
  /** index into rates */
  r: number;
  /** index into seeds */
  s: number;
}

/** The paper's best rate, 0.025, is the figure's opening state. */
export const DEFAULTS: Settings = { r: 5, s: 0 };
export const GROUPS = 10;
/** Rows per training fold before downsampling: 4/5 of 60,000 impressions. */
export const FOLD_ROWS = 48000;

const key = (w: number, seed: number) => `${w}|${seed}`;
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

export function decode(raw: RawData): CtrData {
  const runs = new Map<string, Run>();
  for (const h of raw.hist) {
    const idx: number[] = [];
    h.n.forEach((v, i) => v > 0 && idx.push(i));
    const p = new Float64Array(idx.map((i) => sigmoid((h.lo + i + 0.5) * raw.bin)));
    const n = new Float64Array(idx.map((i) => h.n[i]));
    const k = new Float64Array(idx.map((i) => h.k[i]));
    runs.set(key(h.w, h.seed), {
      w: h.w,
      seed: h.seed,
      rows: h.rows,
      p,
      n,
      k,
      impressions: n.reduce((a, v) => a + v, 0),
      clicks: k.reduce((a, v) => a + v, 0),
    });
  }
  return { rates: raw.rates, seeds: raw.seeds, runs };
}

export function run(d: CtrData, s: Settings): Run {
  const r = d.runs.get(key(d.rates[s.r], d.seeds[s.s]));
  if (!r) throw new Error(`no run for rate ${d.rates[s.r]}, seed ${d.seeds[s.s]}`);
  return r;
}

/** The paper's correction from training-space p to live-space q for negative rate w. */
export const recalibrate = (p: number, w: number): number => p / (p + (1 - p) / w);

/** Predictions of a run, raw (training space) or recalibrated. */
export function predictions(r: Run, recal: boolean): Float64Array {
  return recal ? r.p.map((p) => recalibrate(p, r.w)) : r.p;
}

/** Binary entropy in nats. */
export const entropy = (b: number): number => -(b * Math.log(b) + (1 - b) * Math.log(1 - b));

/**
 * Normalized entropy (log loss over the entropy of the background CTR),
 * calibration (predicted clicks over observed clicks) and AUC (ties within a
 * bin count one half) for predictions q over a run's bins.
 */
export function metrics(r: Run, q: Float64Array): Metrics {
  let h = 0;
  let predicted = 0;
  for (let i = 0; i < q.length; i++) {
    h -= r.k[i] * Math.log(q[i]) + (r.n[i] - r.k[i]) * Math.log(1 - q[i]);
    predicted += r.n[i] * q[i];
  }
  const base = r.clicks / r.impressions;
  // AUC: bins are sorted by prediction, so each click outranks every non-click in lower bins
  let negBelow = 0;
  let wins = 0;
  for (let i = 0; i < q.length; i++) {
    const neg = r.n[i] - r.k[i];
    wins += r.k[i] * (negBelow + neg / 2);
    negBelow += neg;
  }
  return {
    ne: h / r.impressions / entropy(base),
    cal: predicted / r.clicks,
    auc: wins / (r.clicks * (r.impressions - r.clicks)),
  };
}

/**
 * Reliability groups: consecutive bins are merged until a group holds about
 * 1/count of the impressions. Each group reports its mean prediction, its
 * observed CTR, and a 95% Wilson interval [lo, hi] on the observed CTR.
 */
export function groups(r: Run, q: Float64Array, count = GROUPS): Group[] {
  const out: Group[] = [];
  let n = 0;
  let k = 0;
  let sp = 0;
  let cum = 0;
  const flush = () => {
    const obs = k / n;
    const z = 1.96;
    const den = 1 + (z * z) / n;
    const mid = (obs + (z * z) / (2 * n)) / den;
    const half = (z * Math.sqrt((obs * (1 - obs)) / n + (z * z) / (4 * n * n))) / den;
    out.push({ impressions: n, clicks: k, predicted: sp / n, observed: obs, lo: Math.max(0, mid - half), hi: mid + half });
    n = 0;
    k = 0;
    sp = 0;
  };
  for (let i = 0; i < q.length; i++) {
    n += r.n[i];
    k += r.k[i];
    sp += r.n[i] * q[i];
    cum += r.n[i];
    if (cum >= (r.impressions * (out.length + 1)) / count - 1e-9 && i < q.length - 1) flush();
  }
  if (n > 0) flush();
  return out;
}

/** Recalibrated NE for every rate and seed, for the strip chart: ne[r][s]. */
export function neGrid(d: CtrData): number[][] {
  return d.rates.map((_, ri) =>
    d.seeds.map((_, si) => {
      const r = run(d, { r: ri, s: si });
      return metrics(r, predictions(r, true)).ne;
    }),
  );
}

export const mean = (xs: number[]): number => xs.reduce((a, v) => a + v, 0) / xs.length;
