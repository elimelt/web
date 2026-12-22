// Markup for the hash-family figure, a static figure. One strip per key set
// shows the relative error of HyperLogLog under each of the seven families,
// one dot per seed; below, one histogram per key set compares the register
// values of multiply-shift's median seed with the distribution under a random
// hash. The runs come from data.ts, which test/hash-families.gen.mjs writes
// with simulate() from model.ts and the tests check against a fresh run.

import { esc, num } from "../../shared/format";
import { RUNS } from "./data";
import { FAMILIES, floorTest, KEYSETS, M, modelHist, TRIALS, type Family, type KeySet, type Result } from "./model";

const W = 600;
const SE = 1.04 / Math.sqrt(M);

/** The family whose register histogram is drawn for every key set. */
export const SHOW: Family = "ms";

/** Panel titles, shorter than the model's labels. */
export const TITLES: Record<KeySet, string> = {
  dense: "Dense IDs 0, 1, …, n − 1",
  stride: "Multiples of 1024",
  scrambled: "Scrambled IDs",
};

/** Ratio axis: log2(estimate / n) from -2 to +2. */
const LMIN = -2;
const LMAX = 2;

const familyOf = (f: Family) => FAMILIES.find((x) => x.id === f)!;

export function strip(r: Result, last: boolean): string {
  const L = { left: 132, right: 56, top: 30, row: 22, bottom: last ? 40 : 22 };
  const H = L.top + L.row * r.rows.length + L.bottom;
  const pw = W - L.left - L.right;
  const x = (e: number) => {
    const l = Math.log2(Math.max(1e-9, 1 + e));
    return L.left + ((Math.max(LMIN, Math.min(LMAX, l)) - LMIN) / (LMAX - LMIN)) * pw;
  };
  const parts: string[] = [];
  const yb = L.top + L.row * r.rows.length;
  parts.push(`<text class="hfam-title" x="0" y="14">${esc(TITLES[r.ks])}</text>`);
  parts.push(`<text class="hfam-axis" x="${W - 4}" y="14" text-anchor="end">rms error</text>`);
  parts.push(`<rect class="hfam-band" x="${x(-SE * 2).toFixed(1)}" y="${L.top - 4}" width="${(x(SE * 2) - x(-SE * 2)).toFixed(1)}" height="${(yb - L.top + 4).toFixed(1)}"/>`);
  for (const [ratio, label] of [[0.25, "¼"], [0.5, "½"], [1, "1"], [2, "2"], [4, "4"]] as const) {
    const xv = x(ratio - 1);
    parts.push(`<line class="hfam-grid${ratio === 1 ? " hfam-one" : ""}" x1="${xv.toFixed(1)}" x2="${xv.toFixed(1)}" y1="${L.top - 4}" y2="${yb}"/>`);
    parts.push(`<text class="hfam-tick" x="${xv.toFixed(1)}" y="${yb + 15}" text-anchor="middle">${label}</text>`);
  }
  if (last) parts.push(`<text class="hfam-axis" x="${L.left + pw / 2}" y="${H - 4}" text-anchor="middle">estimate ÷ n (log scale)</text>`);
  r.rows.forEach((row, i) => {
    const yc = L.top + L.row * i + L.row / 2;
    parts.push(`<text class="hfam-label" x="${L.left - 8}" y="${(yc + 4).toFixed(1)}" text-anchor="end">${esc(familyOf(row.family).short)}</text>`);
    parts.push(`<line class="hfam-rule" x1="${L.left}" x2="${W - L.right}" y1="${yc.toFixed(1)}" y2="${yc.toFixed(1)}"/>`);
    row.errors.forEach((e, t) => {
      const jitter = (((t * 7) % 9) - 4) * 1.3;
      const l = Math.log2(Math.max(1e-9, 1 + e));
      const out = l < LMIN || l > LMAX;
      parts.push(`<circle class="hfam-dot${out ? " hfam-clip" : ""}" cx="${x(e).toFixed(1)}" cy="${(yc + jitter).toFixed(1)}" r="2.4"/>`);
    });
    parts.push(`<line class="hfam-med" x1="${x(row.median).toFixed(1)}" x2="${x(row.median).toFixed(1)}" y1="${(yc - 8).toFixed(1)}" y2="${(yc + 8).toFixed(1)}"/>`);
    const bad = row.rms > 2 * SE;
    parts.push(`<text class="hfam-rms${bad ? " hfam-bad" : ""}" x="${W - 4}" y="${(yc + 4).toFixed(1)}" text-anchor="end">${num(row.rms * 100, row.rms < 0.1 ? 1 : 0)}%</text>`);
  });
  const within = r.rows.filter((row) => row.rms <= 2 * SE).map((row) => familyOf(row.family).label);
  const label = `${TITLES[r.ks]}: relative error of HyperLogLog with ${M} registers under seven hash families, ${TRIALS} seeds each, for n = ${r.n.toLocaleString("en-US")} keys. Within twice the random-hash error: ${within.length ? within.join(", ") : "none"}.`;
  return `<svg class="hfam-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

/** Register values k0..k1 shown for a histogram: wherever either distribution exceeds 0.2%. */
export function histRange(hist: number[], model: number[]): [number, number] {
  let k0 = model.length - 1;
  let k1 = 0;
  for (let k = 0; k < model.length; k++) {
    if (model[k] > 0.002 || hist[k] > 0.002) {
      k0 = Math.min(k0, k);
      k1 = Math.max(k1, k);
    }
  }
  return [k0, k1];
}

const HW = 300;

export function histogram(r: Result, show: Family = SHOW): string {
  const row = r.rows.find((x) => x.family === show)!;
  const model = modelHist(r.n);
  const L = { left: 40, right: 8, top: 30, bottom: 36 };
  const H = 200;
  const [k0, k1] = histRange(row.hist, model);
  const pw = HW - L.left - L.right;
  const ph = H - L.top - L.bottom;
  const ytop = Math.ceil(Math.max(0.5, ...row.hist.slice(k0, k1 + 1), ...model.slice(k0, k1 + 1)) * 10) / 10;
  const bw = pw / (k1 - k0 + 1);
  const xc = (k: number) => L.left + (k - k0 + 0.5) * bw;
  const y = (v: number) => L.top + (1 - v / ytop) * ph;
  const parts: string[] = [];
  parts.push(`<text class="hfam-title" x="0" y="14">${esc(TITLES[r.ks])}</text>`);
  for (let t = 0; t <= ytop + 1e-9; t += ytop > 0.5 ? 0.2 : 0.1) {
    parts.push(`<line class="hfam-grid" x1="${L.left}" x2="${HW - L.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
    parts.push(`<text class="hfam-tick" x="${L.left - 5}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t, 1)}</text>`);
  }
  const every = k1 - k0 > 12 ? 2 : 1;
  for (let k = k0; k <= k1; k++) {
    const h = row.hist[k];
    parts.push(`<rect class="hfam-bar" x="${(xc(k) - bw * 0.36).toFixed(1)}" y="${y(h).toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${(y(0) - y(h)).toFixed(1)}"/>`);
    parts.push(`<circle class="hfam-model" cx="${xc(k).toFixed(1)}" cy="${y(model[k]).toFixed(1)}" r="3.2"/>`);
    if ((k - k0) % every === 0) parts.push(`<text class="hfam-tick" x="${xc(k).toFixed(1)}" y="${H - L.bottom + 15}" text-anchor="middle">${k}</text>`);
  }
  parts.push(`<text class="hfam-axis" x="${L.left + pw / 2}" y="${H - 4}" text-anchor="middle">register value</text>`);
  const label = `${TITLES[r.ks]}: register values for the median seed under ${familyOf(show).long}, against the distribution under a random hash.`;
  return `<svg class="hfam-chart hfam-hist" viewBox="0 0 ${HW} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

/** How many of multiply-shift's seeds on dense keys leave every register at the floor or above, and the random-hash odds. */
export function floorSentence(r: Result, show: Family = SHOW): string {
  const row = r.rows.find((x) => x.family === show)!;
  const { k, p } = floorTest(r.n);
  const floored = row.mins.filter((x) => x >= k).length;
  const exp = Math.floor(Math.log10(p));
  const mant = p / 10 ** exp;
  return `On dense IDs, ${floored} of the ${TRIALS} ${familyOf(show).long} functions leave every register at ${k} or above, which a random hash does with probability ${num(mant, 0)} × 10<sup>${num(exp, 0)}</sup>.`;
}

export interface Props {
  seed?: number;
}

export function render(_props: Props = {}): string {
  const runs = KEYSETS.map(({ id }) => RUNS.find((r) => r.ks === id)!);
  const n = runs[0].n;
  return [
    `<figure class="hfam">`,
    `<div class="hfam-legend" aria-hidden="true"><span class="hfam-key hfam-key-dot">one seed</span><span class="hfam-key hfam-key-med">median</span><span class="hfam-key hfam-key-band">±2 × 1.04/√m</span><span class="hfam-key hfam-key-bad">rms above twice that</span></div>`,
    `<div class="hfam-strips">${runs.map((r, i) => strip(r, i === runs.length - 1)).join("")}</div>`,
    `<div class="hfam-legend" aria-hidden="true"><span class="hfam-key hfam-key-bar">${esc(familyOf(SHOW).label)}, seed with the median estimate</span><span class="hfam-key hfam-key-model">random hash</span></div>`,
    `<div class="hfam-hists">${runs.map((r) => histogram(r)).join("")}</div>`,
    `<figcaption>Simulation: 32-bit versions of the seven hash families feed a HyperLogLog sketch with m = ${M} registers and Ertl's estimator, ${TRIALS} independent seeds per family, n = ${n.toLocaleString("en-US")} integer keys (not the pageview data). Scrambled IDs are 0, …, n − 1 passed through a fixed invertible mixing function. ${floorSentence(runs[0])}</figcaption>`,
    `</figure>`,
  ].join("");
}
