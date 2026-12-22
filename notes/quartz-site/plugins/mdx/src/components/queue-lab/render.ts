// Markup for the queue-lab figure, a static figure built from simulation runs
// at build time. One FCFS server with Poisson arrivals is simulated for three
// service-time distributions (exponential, constant and bimodal, all with
// mean 1). Two panels give the mean and the p99 of response time against
// load, with the exact result dashed where a formula exists; a third gives
// the fraction of jobs slower than t at one load, beside a table of the same
// runs' statistics.

import { esc } from "../../shared/format";
import { DISTS, quantile, SEEDS, detail as runDetail, point as runPoint, spread, SWEEP_RHOS, theory, type Config, type Detail, type Dist, type Point, type Stats } from "./model";

export const W = 320;
export const H = 250;
const M = { left: 44, right: 10, top: 26, bottom: 42 };
const Y_MIN = 0.5;
const Y_MAX = 1000;
export const ORDER: Dist[] = ["exp", "det", "bimodal"];
const COLORS: Record<Dist, string> = { exp: "var(--fig-blue)", det: "var(--fig-green)", bimodal: "var(--fig-orange)" };
const SHORT: Record<Dist, string> = { exp: "Exponential", det: "Constant", bimodal: "Bimodal" };

export const fmt = (v: number): string => {
  if (!Number.isFinite(v)) return "∞";
  if (v >= 100) return v.toFixed(0);
  if (v >= 10) return v.toFixed(1);
  return v.toFixed(2);
};

export interface Props {
  rho?: number;
  seed?: number;
}

export function configFrom(props: Props): { rho: number; seed: number } {
  const rho = typeof props.rho === "number" ? Math.min(Math.max(props.rho, 0.05), 0.95) : 0.8;
  const seed = typeof props.seed === "number" ? props.seed : 1;
  return { rho, seed };
}

export const configOf = (dist: Dist, rho: number): Config => ({ servers: 1, policy: "shared", dist, rho });

export function sweep(config: Config, seed: number): Point[] {
  return SWEEP_RHOS.map((rho, i) => runPoint(config, rho, seed + 1000 * (i + 1)));
}

// ---- response time against load ------------------------------------------------

const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;
const xOf = (rho: number) => M.left + rho * plotW;
const yOf = (v: number) => {
  const c = Math.min(Math.max(v, Y_MIN), Y_MAX);
  return M.top + (1 - (Math.log(c) - Math.log(Y_MIN)) / (Math.log(Y_MAX) - Math.log(Y_MIN))) * plotH;
};

function theoryPath(dist: Dist, key: "mean" | "p99"): string {
  const pts: string[] = [];
  for (let rho = 0.02; rho <= 0.971; rho += 0.01) {
    const v = theory(configOf(dist, rho), rho)?.[key];
    if (v === undefined) return "";
    pts.push(`${pts.length ? "L" : "M"}${xOf(rho).toFixed(1)} ${yOf(v).toFixed(1)}`);
  }
  return `<path class="ql-theory" d="${pts.join("")}"/>`;
}

function seriesSvg(dist: Dist, points: Point[], key: "mean" | "p99"): string {
  const parts: string[] = [];
  const mids = points.map((p) => ({ rho: p.rho, ...spread(p.runs, key) }));
  parts.push(`<path class="ql-line" d="${mids.map((m, i) => `${i ? "L" : "M"}${xOf(m.rho).toFixed(1)} ${yOf(m.mid).toFixed(1)}`).join("")}"/>`);
  for (const m of mids) {
    const x = xOf(m.rho).toFixed(1);
    if (m.hi > m.lo) parts.push(`<line class="ql-bar" x1="${x}" x2="${x}" y1="${yOf(m.lo).toFixed(1)}" y2="${yOf(m.hi).toFixed(1)}"/>`);
    const title = `<title>${SHORT[dist]} service, load ${m.rho}: ${key === "mean" ? "mean" : "p99"} ${fmt(m.mid)} (seeds ${fmt(m.lo)} to ${fmt(m.hi)})</title>`;
    parts.push(`<circle class="ql-pt" cx="${x}" cy="${yOf(m.mid).toFixed(1)}" r="2.8">${title}</circle>`);
  }
  return `<g class="ql-series" style="--c:${COLORS[dist]}">${theoryPath(dist, key)}${parts.join("")}</g>`;
}

export function loadChart(sweeps: Record<Dist, Point[]>, key: "mean" | "p99", rho: number): string {
  const parts: string[] = [`<text class="ql-title" x="${M.left}" y="15">${key === "mean" ? "Mean response time" : "p99 response time"}</text>`];
  for (const tick of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]) {
    const y = yOf(tick).toFixed(1);
    const major = String(tick)[0] === "1";
    parts.push(`<line class="ql-grid" x1="${M.left}" x2="${W - M.right}" y1="${y}" y2="${y}"/>`);
    if (major || tick <= 50) parts.push(`<text class="ql-tick" x="${M.left - 5}" y="${(yOf(tick) + 4).toFixed(1)}" text-anchor="end">${tick}</text>`);
  }
  for (let r = 0; r <= 10; r += 2) {
    parts.push(`<text class="ql-tick" x="${xOf(r / 10)}" y="${H - M.bottom + 15}" text-anchor="middle">${r === 10 ? "1" : r === 0 ? "0" : `0.${r}`}</text>`);
  }
  parts.push(
    `<text class="ql-axis" x="${M.left + plotW / 2}" y="${H - 6}" text-anchor="middle">load ρ</text>`,
    `<line class="ql-yaxis" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${H - M.bottom}"/>`,
    `<line class="ql-now" x1="${xOf(rho)}" x2="${xOf(rho)}" y1="${M.top}" y2="${H - M.bottom}"/>`,
  );
  for (const dist of ORDER) parts.push(seriesSvg(dist, sweeps[dist], key));
  const label = `${key === "mean" ? "Mean" : "p99"} response time against load for one FCFS server with exponential, constant and bimodal service, in mean service times, log scale.`;
  return `<svg class="ql-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

// ---- distribution at one load ------------------------------------------------------

const P_MIN = 1e-4;

export function niceCeil(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 4, 5, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

/** Ticks from 0 to a niceCeil value in steps of 1, 2 or 5 times a power of ten, so every label is short and exact. */
export function ccdfTicks(xmax: number): number[] {
  const p = Math.pow(10, Math.floor(Math.log10(xmax) + 1e-9));
  const m = Math.round((xmax / p) * 10) / 10;
  const n = m === 2 || m === 4 || m === 8 ? 4 : 5;
  return Array.from({ length: n + 1 }, (_, i) => (xmax * i) / n);
}

/** A tick value without trailing zeros or float noise: 0, 0.5, 20, 150. */
export const tickLabel = (v: number): string => String(+v.toPrecision(6));

export function ccdfChart(details: Record<Dist, Detail>, rho: number): string {
  const xmax = niceCeil(Math.max(...ORDER.map((d) => quantile(details[d].sorted, 0.9999))));
  const x = (t: number) => M.left + (Math.min(t, xmax) / xmax) * plotW;
  const y = (p: number) => M.top + (Math.log10(Math.max(p, P_MIN)) / Math.log10(P_MIN)) * plotH;
  const parts: string[] = [`<text class="ql-title" x="${M.left}" y="15">Fraction slower than t, at ρ = ${rho}</text>`];
  for (const p of [1, 0.1, 0.01, 0.001, 0.0001]) {
    parts.push(
      `<line class="${p === 0.01 ? "ql-grid ql-grid-strong" : "ql-grid"}" x1="${M.left}" x2="${W - M.right}" y1="${y(p)}" y2="${y(p)}"/>`,
      `<text class="ql-tick" x="${M.left - 5}" y="${y(p) + 4}" text-anchor="end">${p === 1 ? "1" : p === 0.1 ? "10%" : p === 0.01 ? "1%" : p === 0.001 ? "0.1%" : "0.01%"}</text>`,
    );
  }
  // No label at t = 0: it would sit on the "0.01%" of the y axis.
  for (const t of ccdfTicks(xmax).slice(1)) parts.push(`<text class="ql-tick" x="${x(t)}" y="${H - M.bottom + 15}" text-anchor="middle">${tickLabel(t)}</text>`);
  parts.push(
    `<text class="ql-axis" x="${M.left + plotW / 2}" y="${H - 6}" text-anchor="middle">response time t</text>`,
    `<line class="ql-yaxis" x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${H - M.bottom}"/>`,
  );
  for (const dist of ORDER) {
    const sorted = details[dist].sorted;
    const n = sorted.length;
    const g: string[] = [];
    const th = theory(configOf(dist, rho));
    if (th?.ccdf) {
      const pts: string[] = [];
      for (let i = 0; i <= 120; i++) {
        const t = (xmax * i) / 120;
        const p = th.ccdf(t);
        if (p < P_MIN) break;
        pts.push(`${pts.length ? "L" : "M"}${x(t).toFixed(1)} ${y(p).toFixed(1)}`);
      }
      g.push(`<path class="ql-theory" d="${pts.join("")}"/>`);
    }
    // Empirical P(R > t) sampled on a log grid of probabilities, as a step line.
    const pts: string[] = [];
    let prevX = M.left;
    for (let i = 0; i <= 160; i++) {
      const p = Math.pow(10, (i / 160) * Math.log10(P_MIN));
      const idx = Math.min(n - 1, Math.max(0, Math.ceil((1 - p) * n) - 1));
      const px = Math.max(x(i === 0 ? 0 : sorted[idx]), prevX);
      pts.push(`${i ? "L" : "M"}${px.toFixed(1)} ${y(p).toFixed(1)}`);
      prevX = px;
    }
    g.push(`<path class="ql-line" d="${pts.join("")}"/>`);
    parts.push(`<g class="ql-series" style="--c:${COLORS[dist]}">${g.join("")}</g>`);
  }
  const label = `Fraction of jobs slower than t at load ${rho}, one FCFS server, for exponential, constant and bimodal service.`;
  return `<svg class="ql-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

// ---- table at the same load ------------------------------------------------------

const ROWS: { key: keyof Stats; label: string }[] = [
  { key: "mean", label: "Mean" },
  { key: "p50", label: "Median" },
  { key: "p99", label: "p99" },
  { key: "p999", label: "p99.9" },
];

/** The exact value of a statistic, where the model has one. */
export function exactStat(dist: Dist, rho: number, key: keyof Stats): number | undefined {
  const th = theory(configOf(dist, rho));
  if (!th) return undefined;
  if (key === "mean") return th.mean;
  if (key === "p99" && th.p99 !== undefined) return th.p99;
  if (th.ccdf && (key === "p50" || key === "p999")) {
    const q = key === "p50" ? 0.5 : 0.999;
    let lo = 0;
    let hi = 1;
    while (th.ccdf(hi) > 1 - q) hi *= 2;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (th.ccdf(mid) > 1 - q) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  return undefined;
}

export function table(details: Record<Dist, Detail>, rho: number): string {
  const head = `<tr><th scope="col">ρ = ${rho}</th>${ORDER.map((d) => `<th scope="col" style="--c:${COLORS[d]}"><i></i>${SHORT[d]}</th>`).join("")}</tr>`;
  const rows = ROWS.map(({ key, label }) => {
    const cells = ORDER.map((d) => {
      const s = spread(details[d].point.runs, key);
      const e = exactStat(d, rho, key);
      return `<td>${fmt(s.mid)}${e !== undefined ? `<span class="ql-exact">${fmt(e)}</span>` : ""}</td>`;
    }).join("");
    return `<tr><th scope="row">${label}</th>${cells}</tr>`;
  }).join("");
  return `<table class="ql-table"><thead>${head}</thead><tbody>${rows}</tbody></table><p class="ql-note">Simulated, mean of ${SEEDS} seeds; the exact value, where a formula gives one, under it.</p>`;
}

// ---- whole figure -----------------------------------------------------------------

export function render(props: Props): string {
  const { rho, seed } = configFrom(props);
  const sweeps = Object.fromEntries(ORDER.map((d) => [d, sweep(configOf(d, rho), seed)])) as Record<Dist, Point[]>;
  const details = Object.fromEntries(ORDER.map((d) => [d, runDetail(configOf(d, rho), seed)])) as Record<Dist, Detail>;
  const keys = ORDER.map((d) => `<span class="ql-key" style="--c:${COLORS[d]}">${esc(DISTS[d].label)}</span>`).join("");
  return `<figure class="ql">
<div class="ql-legend">${keys}<span class="ql-key ql-key-exact">exact (M/M/1, M/D/1, M/G/1)</span></div>
<div class="ql-panels">
${loadChart(sweeps, "mean", rho)}
${loadChart(sweeps, "p99", rho)}
${ccdfChart(details, rho)}
<div class="ql-nums">${table(details, rho)}</div>
</div>
<figcaption>Simulation of one FCFS server with Poisson arrivals, ${SEEDS} seeds per load; times are in mean service times, on log scales. Each point is the mean over the seeds and its bar spans them. The vertical line marks ρ = ${rho}, the load of the distribution and the table.</figcaption>
</figure>`;
}
