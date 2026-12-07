// Markup for the tail-bound figure: on a log scale, the exact probability that
// the mean of n iid draws exceeds its expectation by at least eps, against the
// Markov, Chebyshev, Chernoff and Hoeffding bounds and the normal
// approximation. The build draws the default scenario; the client redraws it
// from the same functions when the reader changes the variable, n or eps.

import { esc, num } from "../../shared/format";
import { DISTS, NS, exactTail, valuesAt, window, type Curve, type Dist, type DistName, type SumTail, type Values } from "./model";

export const W = 640;
export const H = 300;
export const M = { left: 64, right: 18, top: 26, bottom: 46 };

export const CURVES: { key: Curve; label: string }[] = [
  { key: "exact", label: "exact" },
  { key: "markov", label: "Markov" },
  { key: "chebyshev", label: "Chebyshev" },
  { key: "chernoff", label: "Chernoff" },
  { key: "hoeffding", label: "Hoeffding" },
  { key: "normal", label: "normal approx." },
];

const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const sup = (k: number) => String(k).split("").map((c) => SUP[Number(c)]).join("");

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

export function chart(s: Scene, eps: number): string {
  const { dist, n, tail, xmax, ymin } = s;
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const lx = (e: number) => M.left + (e / xmax) * pw;
  const ly = (l10: number) => M.top + (-Math.max(l10, ymin) / -ymin) * ph;
  const parts: string[] = [];
  const ystep = -ymin <= 6 ? 1 : -ymin <= 12 ? 2 : 5;
  for (let e = 0; e >= ymin; e -= ystep) {
    const y = ly(e).toFixed(1);
    parts.push(`<line class="tb-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    parts.push(`<text class="tb-tick" x="${M.left - 6}" y="${(+y + 4).toFixed(1)}" text-anchor="end">${e === 0 ? "1" : `10⁻${sup(-e)}`}</text>`);
  }
  const xstep = niceStep(xmax, 5);
  const digits = xstep >= 1 ? 0 : xstep >= 0.1 ? 1 : xstep >= 0.01 ? 2 : 3;
  const dig = xstep * 10 ** digits === Math.round(xstep * 10 ** digits) ? digits : digits + 1;
  for (let k = 0; k * xstep <= xmax + 1e-9; k++) {
    const x = lx(k * xstep).toFixed(1);
    parts.push(`<line class="tb-grid" x1="${x}" x2="${x}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    const minor = k % 2 === 1 ? " tb-minor" : "";
    // The origin is left unlabelled so its label cannot meet the lowest y label.
    if (k > 0) parts.push(`<text class="tb-tick${minor}" x="${x}" y="${H - M.bottom + 16}" text-anchor="middle">${num(k * xstep, dig)}</text>`);
  }
  parts.push(`<text class="tb-axis" x="${(M.left + W - M.right) / 2}" y="${H - 6}" text-anchor="middle">deviation ε of the mean above μ</text>`);
  parts.push(`<text class="tb-axis" x="${M.left + 4}" y="${M.top - 9}">P(mean − μ ≥ ε), log scale</text>`);

  // Bounds and the normal approximation, sampled on a grid and cut at the floor.
  const STEPS = 240;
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
  const label = `Exact upper tail of the mean of ${n} draws of a ${dist.label}, with the Markov, Chebyshev, Chernoff and Hoeffding bounds and the normal approximation, on a log scale.`;
  return `<svg class="tb-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function readout(s: Scene, eps: number): string {
  const v = valuesAt(s.dist, s.n, s.tail, eps);
  const rows = CURVES.map((c) => {
    const r = c.key === "exact" ? "" : ratio(v[c.key] - v.exact);
    return `<tr class="tb-row-${c.key}"><td><span class="tb-swatch tb-sw-${c.key}"></span>${c.label}</td><td>${prob(v[c.key])}</td><td>${r}</td></tr>`;
  });
  return [
    `<table class="tb-table"><thead><tr><th>At ε = ${num(eps, 3)}</th><th>P</th><th>÷ exact</th></tr></thead><tbody>`,
    ...rows,
    `</tbody></table>`,
  ].join("");
}

export function facts(s: Scene): string {
  const d = s.dist;
  const sig = d.variance < 0.1 ? num(d.variance, 4) : num(d.variance, 3).replace(/0+$/, "").replace(/\.$/, "");
  return `μ = ${num(d.mean, d.mean % 1 ? 2 : 0)}, σ² = ${sig}, range [${d.a}, ${d.b}], n = ${s.n}`;
}

/** The deviation shown at slider position pos (0..1000). */
export const epsAt = (s: Scene, pos: number) => (pos / 1000) * s.xmax;

export interface Props {
  dist?: string;
  n?: number;
  /** Opening deviation, as an absolute eps; the slider takes the nearest position. */
  eps?: number;
}

export function render(props: Props): string {
  const name: DistName = props.dist === "rare" || props.dist === "die" ? props.dist : "coin";
  const n = typeof props.n === "number" && NS.includes(props.n) ? props.n : 100;
  const s = scene(name, n);
  const given = typeof props.eps === "number" && props.eps > 0 ? Math.min(props.eps, s.xmax) : undefined;
  const pos = given === undefined ? 300 : Math.round((given / s.xmax) * 1000);
  const eps = given ?? epsAt(s, pos);
  const buttons = (Object.keys(DISTS) as DistName[])
    .map((k) => `<button type="button" name="${k}" aria-pressed="${k === name}" disabled>${esc(DISTS[k].label)}</button>`)
    .join("");
  return [
    `<figure class="tb" data-dist="${name}"${given === undefined ? "" : ` data-eps="${given}"`}>`,
    `<div class="tb-dists" role="group" aria-label="Distribution of each draw">${buttons}</div>`,
    `<div class="tb-controls">`,
    `<label class="tb-slider"><span>draws n <output name="n-out">${n}</output></span><input type="range" name="n" min="0" max="${NS.length - 1}" step="1" value="${NS.indexOf(n)}" disabled></label>`,
    `<label class="tb-slider"><span>deviation ε <output name="eps-out">${num(eps, 3)}</output></span><input type="range" name="eps" min="0" max="1000" step="1" value="${pos}" disabled></label>`,
    `</div>`,
    `<div class="tb-legend" aria-hidden="true">${CURVES.map((c) => `<span class="tb-key tb-key-${c.key}">${c.label}</span>`).join("")}</div>`,
    `<div class="tb-plot" data-part="chart">${chart(s, eps)}</div>`,
    `<p class="tb-facts" data-part="facts">${facts(s)}</p>`,
    `<div class="tb-readout" data-part="readout" aria-live="polite">${readout(s, eps)}</div>`,
    `<figcaption>Computed in the page, no sampling. The exact one-sided tail P(X̄ − μ ≥ ε) is a log-space binomial sum for the two Bernoulli variables and an n-fold convolution of the probability mass function for the die. Markov is applied to the nonnegative sum, Chebyshev is its two-sided form, Chernoff is minimized over s numerically, and Hoeffding uses only the range. The normal approximation is not a bound: where its dashed curve lies below the exact tail, it underestimates the probability.</figcaption>`,
    `</figure>`,
  ].join("");
}
