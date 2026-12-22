// Markup for the tail-bound figure, a static figure. The build computes, on a
// log scale, the exact probability that the mean of n iid draws exceeds its
// expectation by at least eps, against the Markov, Chebyshev, Chernoff and
// Hoeffding bounds and the normal approximation. It draws three panels: the
// tail against eps for a fair coin at n = 100 and for a rare event at
// n = 1000, and each bound divided by the exact tail against n for the coin at
// a fixed eps. A table gives the values at the two marked deviations. No
// script loads.

import { esc, num } from "../../shared/format";
import { DISTS, exactTail, valuesAt, window, type Curve, type Dist, type DistName, type SumTail, type Values } from "./model";

export const W = 320;
export const H = 236;
export const M = { left: 50, right: 18, top: 24, bottom: 40 };

export const CURVES: { key: Curve; label: string }[] = [
  { key: "exact", label: "exact" },
  { key: "markov", label: "Markov" },
  { key: "chebyshev", label: "Chebyshev" },
  { key: "chernoff", label: "Chernoff" },
  { key: "hoeffding", label: "Hoeffding" },
  { key: "normal", label: "normal approx." },
];

/** The two tail panels, and the coin and deviation the ratio panel follows over n. */
export const TAILS: { dist: DistName; n: number; eps: number }[] = [
  { dist: "coin", n: 100, eps: 0.1 },
  { dist: "rare", n: 1000, eps: 0.05 },
];
export const RATIO = { dist: "coin" as DistName, eps: 0.1, ns: Array.from({ length: 100 }, (_, i) => 10 * (i + 1)), marks: [100, 1000] };

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (k: number) => String(k).split("").map((c) => SUP[Number(c)]).join("");
const pow10 = (e: number) => (e === 0 ? "1" : e === 1 ? "10" : e < 0 ? `10⁻${sup(-e)}` : `10${sup(e)}`);

/** A probability given as a natural log, written as 0.028 or 2.8 × 10⁻⁵. */
export function prob(lnP: number): string {
  if (lnP === -Infinity) return "0";
  const l = lnP / Math.LN10;
  if (l >= -2.5) return Math.exp(lnP) >= 0.995 ? "1" : String(Number(Math.exp(lnP).toPrecision(2)));
  let e = Math.floor(l);
  let m = Number((10 ** (l - e)).toFixed(1));
  if (m >= 10) {
    m = 1;
    e += 1;
  }
  return `${num(m, 1)} × 10⁻${sup(-e)}`;
}

/** The ratio bound / exact, given as a difference of natural logs. */
export function ratio(lnR: number): string {
  if (!Number.isFinite(lnR)) return "–";
  const r = Math.exp(lnR);
  if (r < 0.000995) {
    const l = lnR / Math.LN10;
    let e = Math.floor(l);
    let m = Number((10 ** (l - e)).toFixed(1));
    if (m >= 10) {
      m = 1;
      e += 1;
    }
    return `${num(m, 1)}\u202f×\u202f10⁻${sup(-e)}×`;
  }
  if (r < 0.995) return `${Number(r.toPrecision(2))}×`;
  if (r < 9.95) return `${num(r, 1)}×`;
  if (r < 1e5) return `${Math.round(r).toLocaleString("en-US")}×`;
  const l = lnR / Math.LN10;
  const e = Math.floor(l);
  return `${num(10 ** (l - e), 1)} × 10${sup(e)}×`;
}

export interface Scene {
  dist: Dist;
  n: number;
  tail: SumTail;
  xmax: number;
  ymin: number;
}

export function scene(name: DistName, n: number): Scene {
  const dist = DISTS[name];
  const tail = exactTail(dist, n);
  const w = window(dist, n, tail);
  return { dist, n, tail, xmax: w.xmax, ymin: w.ymin };
}

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}

const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

/** Horizontal grid lines and labels for decades ymin..ymax of a log10 axis. */
function yAxis(ymin: number, ymax: number, ly: (l: number) => number): string[] {
  const parts: string[] = [];
  const span = ymax - ymin;
  const ystep = span <= 6 ? 1 : span <= 12 ? 2 : 5;
  for (let e = Math.ceil(ymin / ystep) * ystep; e <= ymax; e += ystep) {
    const y = ly(e).toFixed(1);
    parts.push(`<line class="tb-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    parts.push(`<text class="tb-tick" x="${M.left - 5}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${pow10(e)}</text>`);
  }
  return parts;
}

/** The tail against eps for one variable and n, with a marker at `eps`. */
export function tailChart(s: Scene, eps: number, title: string): string {
  const { dist, n, tail, xmax, ymin } = s;
  const lx = (e: number) => M.left + (e / xmax) * PW;
  const ly = (l10: number) => M.top + (-Math.max(l10, ymin) / -ymin) * PH;
  const parts: string[] = yAxis(ymin, 0, ly);
  const xstep = niceStep(xmax, 4);
  const digits = xstep >= 1 ? 0 : xstep >= 0.1 ? 1 : xstep >= 0.01 ? 2 : 3;
  const dig = xstep * 10 ** digits === Math.round(xstep * 10 ** digits) ? digits : digits + 1;
  for (let k = 0; k * xstep <= xmax + 1e-9; k++) {
    const x = lx(k * xstep).toFixed(1);
    parts.push(`<line class="tb-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    // The origin is left unlabelled so its label cannot meet the lowest y label.
    if (k > 0) parts.push(`<text class="tb-tick" x="${x}" y="${H - M.bottom + 15}" text-anchor="middle">${num(k * xstep, dig)}</text>`);
  }
  parts.push(`<text class="tb-axis" x="${M.left + PW / 2}" y="${H - 5}" text-anchor="middle">deviation ε of the mean above μ</text>`);
  parts.push(`<text class="tb-title" x="${M.left}" y="${M.top - 9}">${esc(title)}</text>`);

  // Bounds and the normal approximation, sampled on a grid and cut at the floor.
  const STEPS = 200;
  const grid: Values[] = [];
  for (let i = 0; i <= STEPS; i++) grid.push(valuesAt(dist, n, tail, (i / STEPS) * xmax));
  for (const c of CURVES) {
    if (c.key === "exact") continue;
    const pts: string[] = [];
    for (let i = 0; i <= STEPS; i++) {
      const l = grid[i][c.key] / Math.LN10;
      pts.push(`${pts.length ? "L" : "M"}${lx((i / STEPS) * xmax).toFixed(1)} ${ly(l).toFixed(1)}`);
      if (l <= ymin) break;
    }
    parts.push(`<path class="tb-line tb-${c.key}" d="${pts.join("")}"/>`);
  }
  // The exact tail is a step function of eps: for eps in (eps(c-1), eps(c)],
  // with eps(c) = c/n - mu, the mean is at least mu + eps exactly when S >= c.
  const level = (c: number) => (c <= tail.lo ? 0 : c > tail.hi ? -Infinity : tail.logSf[c - tail.lo] / Math.LN10);
  const c0 = Math.ceil(n * dist.mean - 1e-9);
  const pts: string[] = [`M${lx(0).toFixed(1)} ${ly(level(c0)).toFixed(1)}`];
  for (let c = c0 + 1; ; c++) {
    const e = (c - 1) / n - dist.mean;
    if (e >= xmax - 1e-12) {
      pts.push(`H${lx(xmax).toFixed(1)}`);
      break;
    }
    pts.push(`H${lx(e).toFixed(1)}`);
    const l = level(c);
    pts.push(`V${ly(l).toFixed(1)}`);
    if (l <= ymin) break;
  }
  parts.push(`<path class="tb-line tb-exact" d="${pts.join("")}"/>`);

  const xm = lx(Math.min(eps, xmax)).toFixed(1);
  parts.push(`<line class="tb-marker" x1="${xm}" x2="${xm}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  parts.push(`<text class="tb-mlabel" x="${(+xm + 4).toFixed(1)}" y="${M.top + 12}">ε = ${num(eps, eps < 0.1 ? 2 : 1)}</text>`);
  const label = `${title}: the exact upper tail of the mean, the Markov, Chebyshev, Chernoff and Hoeffding bounds and the normal approximation, against ε on a log scale, marked at ε = ${eps}.`;
  return `<svg class="tb-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

/** log10(bound / exact) for every curve but the exact one, at each n of RATIO. */
export function ratioSeries(): { n: number; r: Record<Curve, number> }[] {
  const d = DISTS[RATIO.dist];
  return RATIO.ns.map((n) => {
    const v = valuesAt(d, n, exactTail(d, n), RATIO.eps);
    const r = {} as Record<Curve, number>;
    for (const c of CURVES) r[c.key] = (v[c.key] - v.exact) / Math.LN10;
    return { n, r };
  });
}

/** Each bound divided by the exact tail, against n on a log scale, for the coin at RATIO.eps. */
export function ratioChart(): string {
  const series = ratioSeries();
  const all = series.flatMap((s) => CURVES.filter((c) => c.key !== "exact").map((c) => s.r[c.key]));
  const ymin = Math.floor(Math.min(0, ...all));
  const ymax = Math.ceil(Math.max(...all));
  const n0 = RATIO.ns[0];
  const n1 = RATIO.ns[RATIO.ns.length - 1];
  const lx = (n: number) => M.left + (Math.log10(n / n0) / Math.log10(n1 / n0)) * PW;
  const ly = (l: number) => M.top + ((ymax - l) / (ymax - ymin)) * PH;
  const parts: string[] = yAxis(ymin, ymax, ly);
  for (const n of [10, 20, 50, 100, 200, 500, 1000]) {
    const x = lx(n).toFixed(1);
    parts.push(`<line class="tb-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    parts.push(`<text class="tb-tick" x="${x}" y="${H - M.bottom + 15}" text-anchor="middle">${n}</text>`);
  }
  const one = ly(0).toFixed(1);
  parts.push(`<line class="tb-line tb-exact" x1="${M.left}" x2="${W - M.right}" y1="${one}" y2="${one}"/>`);
  for (const c of CURVES) {
    if (c.key === "exact") continue;
    const d = series.map((s, i) => `${i ? "L" : "M"}${lx(s.n).toFixed(1)} ${ly(s.r[c.key]).toFixed(1)}`).join("");
    parts.push(`<path class="tb-line tb-${c.key}" d="${d}"/>`);
  }
  // The Chernoff ratio at the n the text quotes.
  for (const n of RATIO.marks) {
    const s = series.find((p) => p.n === n)!;
    const x = lx(n);
    const y = ly(s.r.chernoff);
    parts.push(`<circle class="tb-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`);
    const anchor = x > W - M.right - 30 ? "end" : "middle";
    parts.push(`<text class="tb-mlabel" x="${(anchor === "end" ? x - 2 : x).toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="${anchor}">${ratio(s.r.chernoff * Math.LN10)}</text>`);
  }
  parts.push(`<text class="tb-axis" x="${M.left + PW / 2}" y="${H - 5}" text-anchor="middle">draws n, log scale</text>`);
  parts.push(`<text class="tb-title" x="${M.left}" y="${M.top - 9}">Bound ÷ exact tail, fair coin, ε = ${RATIO.eps}</text>`);
  const label = `Each bound and the normal approximation divided by the exact tail, for the mean of n fair coin flips at ε = ${RATIO.eps}, for n from ${n0} to ${n1} on log scales.`;
  return `<svg class="tb-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const titleOf = (d: Dist, n: number) => `${d.name === "coin" ? "Fair coin" : `Rare event, p = ${d.p}`}, n = ${n}`;

/** Probability and ratio to the exact tail of every curve at each tail panel's marked deviation. */
export function table(scenes: Scene[]): string {
  const vals = scenes.map((s, k) => valuesAt(s.dist, s.n, s.tail, TAILS[k].eps));
  const head = scenes.map((s, k) => `<th colspan="2" scope="colgroup">${esc(titleOf(s.dist, s.n))}, ε = ${TAILS[k].eps}</th>`).join("");
  const sub = scenes.map(() => `<th scope="col">P</th><th scope="col">÷ exact</th>`).join("");
  const rows = CURVES.map((c) => {
    const cells = vals.map((v) => `<td>${prob(v[c.key])}</td><td>${c.key === "exact" ? "" : ratio(v[c.key] - v.exact)}</td>`).join("");
    return `<tr class="tb-row-${c.key}"><th scope="row"><span class="tb-swatch tb-sw-${c.key}"></span><span class="tb-name">${c.label}</span></th>${cells}</tr>`;
  });
  return `<table class="tb-table"><thead><tr><td></td>${head}</tr><tr><td></td>${sub}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function render(_props: Record<string, unknown> = {}): string {
  const scenes = TAILS.map((t) => scene(t.dist, t.n));
  const [coin, rare] = scenes;
  return [
    `<figure class="tb">`,
    `<div class="tb-panels">`,
    `<div class="tb-panel tb-a">${tailChart(coin, TAILS[0].eps, titleOf(coin.dist, coin.n))}</div>`,
    `<div class="tb-panel tb-b">${ratioChart()}</div>`,
    `<div class="tb-panel tb-c">${tailChart(rare, TAILS[1].eps, titleOf(rare.dist, rare.n))}</div>`,
    `<div class="tb-legend" aria-hidden="true">${CURVES.map((c) => `<span class="tb-key tb-key-${c.key}">${c.label}</span>`).join("")}</div>`,
    `</div>`,
    `<div class="tb-readout">${table(scenes)}</div>`,
    `<figcaption>Computed at build time, no sampling. The exact one-sided tail P(X̄ − μ ≥ ε) is a log-space binomial sum. Markov is applied to the nonnegative sum, Chebyshev is its two-sided form, Chernoff is minimized over s numerically, and Hoeffding uses only the range. The normal approximation is not a bound: where its dashed curve lies below the exact tail, it underestimates the probability. In the ratio panel the thick line at 1 is the exact tail, n runs in steps of 10 so that 0.6n is an integer, and the dots mark the Chernoff ratio at n = 100 and 1000. Tails below 10⁻³⁰ are cut off.</figcaption>`,
    `</figure>`,
  ].join("");
}
