// Model for the fan-out tree figure. A request tree has tiers of servers
// below a root client. Every call to a server costs one draw from a leaf
// latency distribution recorded on the testbed in
// content/systems/performance/tail-latency-fanout/ (a redis GET, network
// included). A leaf answers after its draw; a mid-tier server answers after
// its own draw plus the slowest of its children; the root waits for the
// slowest of its children. An edge can be hedged: if the child has not
// answered by the q-th percentile of its own response time, a second copy
// goes to another replica and the first answer counts.
//
// The root's distribution is computed exactly on a 2 µs grid under the
// independence assumption: a maximum of k independent children is F^k, a sum
// is a convolution (done with an FFT), and a hedge at delay d gives
// P(T > t) = P(T1 > t) P(T2 > t - d). No DOM access.

import data from "../../../../../../content/systems/performance/tail-latency-fanout/fanout-figure.json";

export const DT = 2; // µs per grid step
export const N = 16384; // grid length: 0 to 32.8 ms
export const MAX_TIERS = 4;
export const MAX_K = 64;

export interface Hist {
  counts: number[];
  n: number;
}

type Raw = { leaf: number[]; root: number[]; leafN: number; rootN: number };
const fanouts = data.fanouts as Record<string, Raw>;

/** Leaf histograms recorded on the testbed: alone (k = 1) and inside fan-outs of 4, 16 and 64. */
export const LEAVES: Record<number, Hist> = Object.fromEntries(
  Object.keys(fanouts).map((k) => [Number(k), { counts: fanouts[k].leaf, n: fanouts[k].leafN }]),
);
export const LEAF_KEYS = Object.keys(LEAVES)
  .map(Number)
  .sort((a, b) => a - b);

/** Lower edge of log bin i, µs. */
export const edge = (i: number): number => data.lo * 10 ** (i / data.perDecade);

/** The recorded histogram's CDF at t µs, log-linear within a bin. */
export function histCdf(h: Hist, t: number): number {
  if (t <= edge(0)) return 0;
  if (t >= edge(data.bins)) return 1;
  const pos = Math.log10(t / data.lo) * data.perDecade;
  const i = Math.floor(pos);
  let below = 0;
  for (let j = 0; j < i; j++) below += h.counts[j];
  return (below + h.counts[i] * (pos - i)) / h.n;
}

/** A distribution on the grid: cdf[j] = P(T <= j DT). Mass past the grid stays unaccounted (cdf < 1 at the end). */
export type Cdf = Float64Array;

/** The leaf distribution on the grid: index j stands for values in ((j - 0.5) DT, (j + 0.5) DT]. */
export function leafCdf(h: Hist): Cdf {
  const out = new Float64Array(N);
  for (let j = 0; j < N; j++) out[j] = histCdf(h, (j + 0.5) * DT);
  return out;
}

const pmfOf = (c: Cdf): Float64Array => {
  const p = new Float64Array(c.length);
  let prev = 0;
  for (let j = 0; j < c.length; j++) {
    p[j] = Math.max(0, c[j] - prev);
    prev = c[j];
  }
  return p;
};

const cdfOf = (p: Float64Array): Cdf => {
  const c = new Float64Array(p.length);
  let s = 0;
  for (let j = 0; j < p.length; j++) c[j] = Math.min(1, (s += p[j]));
  return c;
};

// ---- An in-place radix-2 FFT, for the convolutions.

function fft(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = ((inverse ? 2 : -2) * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const ai = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k + len / 2] = re[i + k] - ar;
        im[i + k + len / 2] = im[i + k] - ai;
        re[i + k] += ar;
        im[i + k] += ai;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
  if (inverse) for (let i = 0; i < n; i++) (re[i] /= n), (im[i] /= n);
}

/** Distribution of the sum of two independent grid variables. */
export function sum(a: Cdf, b: Cdf): Cdf {
  const M = 2 * N;
  const ar = new Float64Array(M);
  const ai = new Float64Array(M);
  const br = new Float64Array(M);
  const bi = new Float64Array(M);
  ar.set(pmfOf(a));
  br.set(pmfOf(b));
  fft(ar, ai, false);
  fft(br, bi, false);
  for (let i = 0; i < M; i++) {
    const r = ar[i] * br[i] - ai[i] * bi[i];
    ai[i] = ar[i] * bi[i] + ai[i] * br[i];
    ar[i] = r;
  }
  fft(ar, ai, true);
  return cdfOf(ar.subarray(0, N).map((v) => Math.max(0, v)));
}

/** The slowest of k independent copies. */
export const maxOf = (c: Cdf, k: number): Cdf => c.map((v) => v ** k);

/** The q-quantile on the grid, interpolated linearly between grid points (µs). Infinity past the grid. */
export function quantile(c: Cdf, q: number): number {
  if (c[0] >= q) return 0;
  for (let j = 1; j < c.length; j++) {
    if (c[j] >= q) return ((j - 1) + (q - c[j - 1]) / (c[j] - c[j - 1])) * DT;
  }
  return Infinity;
}

/** A hedged call: a second copy after the q-quantile delay of c, first answer wins. Returns the delay and the share of calls hedged. */
export function hedge(c: Cdf, q: number): { cdf: Cdf; delay: number; share: number } {
  const D = Math.max(1, Math.round(quantile(c, q) / DT));
  const out = new Float64Array(N);
  for (let j = 0; j < N; j++) out[j] = 1 - (1 - c[j]) * (1 - (j >= D ? c[j - D] : 0));
  // The hedge goes out when the first copy has not answered by D DT.
  return { cdf: out, delay: D * DT, share: 1 - c[D] };
}

export interface Tier {
  /** Children per server of the tier above (or of the root, for tier 1). */
  k: number;
  /** Percentile (0..1) after which a call into this tier is hedged, or null. */
  hedge: number | null;
}

export interface TierResult {
  /** Response time of one server of this tier, as seen by its parent before any hedge. */
  server: Cdf;
  delay: number | null;
  share: number;
}

export interface TreeResult {
  root: Cdf;
  tiers: TierResult[];
  /** Expected calls per root request, hedged copies included, and without hedging. */
  calls: number;
  baseCalls: number;
  leaves: number;
}

/** The root's distribution for a tree, computed bottom-up from the leaf distribution x. */
export function evaluate(tiers: Tier[], x: Cdf): TreeResult {
  const D = tiers.length;
  const results: TierResult[] = new Array(D);
  let server = x; // a leaf's response time
  let calls = 1; // expected calls in the subtree under one server of the current tier, itself included
  let baseCalls = 1;
  let root: Cdf = x;
  for (let d = D - 1; d >= 0; d--) {
    const t = tiers[d];
    let edge = server;
    let share = 0;
    let delay: number | null = null;
    if (t.hedge !== null) {
      const h = hedge(server, t.hedge);
      edge = h.cdf;
      share = h.share;
      delay = h.delay;
    }
    results[d] = { server, delay, share };
    const slowest = maxOf(edge, t.k);
    const below = t.k * calls * (1 + share);
    const baseBelow = t.k * baseCalls;
    if (d > 0) {
      server = sum(x, slowest);
      calls = 1 + below;
      baseCalls = 1 + baseBelow;
    } else {
      root = slowest;
      calls = below;
      baseCalls = baseBelow;
    }
  }
  return { root, tiers: results, calls, baseCalls, leaves: tiers.reduce((a, t) => a * t.k, 1) };
}
