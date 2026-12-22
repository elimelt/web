// Markup for the power iteration figure, a static figure computed at build
// time. The "ratios" preset draws one run per ratio r on a shared log axis,
// each with its bound dashed in the same color, and a table of the steps
// each run took. The "rayleigh" preset draws one run at r = 0.8 with the
// eigenvalue error of the Rayleigh quotient beside the direction error.

import { esc, num } from "../../shared/format";
import { FLOOR, N, TOL, presetById, run, type Preset, type Run } from "./model";

const W = 640;
const H = 250;
// The bottom margin holds two rows, tick numbers and then the axis label, so
// they stay apart at the larger phone font.
const M = { left: 68, right: 22, top: 12, bottom: 48 };
const LOG_TOP = 2;
const LOG_BOTTOM = Math.log10(FLOOR);

/** Series colors, steepest line first. */
export const COLORS = ["blue", "green", "purple", "orange", "red"];

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const pow10 = (e: number): string => (e === 0 ? "1" : `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`);

const niceStep = (steps: number): number => {
  for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500]) if (steps / s <= 6) return s;
  return 1000;
};

/**
 * Drops the points of a polyline that lie within `tol` viewBox units of the
 * segment joining their neighbours, so a straight run on the log axis (the
 * bound, or an error flat at the rounding floor) is drawn with two points.
 */
export function simplify(pts: [number, number][], tol = 0.15): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = out[out.length - 1];
    const [bx, by] = pts[i + 1];
    const [px, py] = pts[i];
    const len = Math.hypot(bx - ax, by - ay);
    const dist = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
    if (dist > tol) out.push(pts[i]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export interface Series {
  run: Run;
  color: string;
}

export function chart(series: Series[], preset: Preset, label: string): string {
  const steps = preset.steps;
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const x = (k: number) => M.left + (k / steps) * plotW;
  const y = (v: number) => M.top + ((LOG_TOP - Math.log10(Math.max(v, FLOOR))) / (LOG_TOP - LOG_BOTTOM)) * plotH;
  const parts: string[] = [];
  for (let e = 0; e >= LOG_BOTTOM; e -= 4) {
    parts.push(
      `<line class="pi-grid" x1="${M.left}" x2="${W - M.right}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/>`,
      `<text class="pi-tick" x="${M.left - 6}" y="${y(10 ** e) + 4}" text-anchor="end">${pow10(e)}</text>`,
    );
  }
  const step = niceStep(steps);
  for (let k = 0; k <= steps; k += step) {
    parts.push(`<text class="pi-tick" x="${x(k)}" y="${H - M.bottom + 19}" text-anchor="middle">${k}</text>`);
  }
  parts.push(
    `<text class="pi-tick pi-axis" x="${W - M.right}" y="${H - 6}" text-anchor="end">step k →</text>`,
    `<line class="pi-tol" x1="${M.left}" x2="${W - M.right}" y1="${y(TOL)}" y2="${y(TOL)}"/>`,
  );
  const path = (vals: number[]) =>
    simplify(vals.map((v, k): [number, number] => [x(k), y(v)]))
      .map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`)
      .join("");
  // Bounds first, so every measured line is drawn over every dashed one.
  for (const s of series) parts.push(`<path class="pi-line pi-bound pi-${s.color}" d="${path(s.run.bound)}"/>`);
  for (const s of series) {
    if (preset.rayleigh) parts.push(`<path class="pi-line pi-value" d="${path(s.run.value)}"/>`);
    parts.push(`<path class="pi-line pi-${s.color}" d="${path(s.run.vector)}"/>`);
  }
  return `<svg class="pi-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

const stepsText = (r: Run, steps: number): string =>
  r.stepsVector !== null ? String(r.stepsVector) : r.ratio >= 1 ? "never" : `more than ${steps}`;

/** One row per ratio: the steps to reach the tolerance, measured and promised by the bound, and the measured factor. */
export function table(series: Series[], preset: Preset): string {
  const rows = series
    .map(({ run: r, color }) => {
      const bound = r.stepsBound === null ? "never" : String(r.stepsBound);
      const rate = r.rate === null ? "–" : num(r.rate, 3);
      return `<tr><th scope="row"><i class="pi-sw pi-sw-${color}"></i>${num(r.ratio, 2)}</th><td>${stepsText(r, preset.steps)}</td><td>${bound}</td><td>${rate}</td></tr>`;
    })
    .join("");
  return `<table class="pi-table"><thead><tr><th scope="col">r</th><th scope="col">steps to ${pow10(-8)}</th><th scope="col">bound's steps</th><th scope="col">factor per step</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** The sentence under the Rayleigh chart. */
export function readoutText(r: Run): string {
  const lines = [
    `The direction is within ${pow10(-8)} after <strong>${r.stepsVector}</strong> steps; the bound promises it by step ${r.stepsBound}.`,
  ];
  if (r.rate !== null) lines.push(`Each step shrinks the direction error by a factor of ${num(r.rate, 3)}.`);
  const at = r.stepsValue === null ? `isn't there after ${r.vector.length - 1} steps` : `gets there after <strong>${r.stepsValue}</strong> steps`;
  lines.push(`The eigenvalue estimate xᵀAx ${at}, shrinking by about r² = ${num(r.ratio ** 2, 3)} per step.`);
  return lines.join(" ");
}

export interface Props {
  preset?: string;
}

/** The whole figure, rendered at build time from a preset. */
export function render(props: Props = {}): string {
  const preset = presetById(props.preset);
  const series = preset.ratios.map((ratio, i) => ({ run: run(ratio, preset.steps), color: COLORS[i] }));
  if (preset.rayleigh) {
    const r = series[0].run;
    const legend = [
      `<span class="pi-key pi-key-blue">— direction error sin θₖ</span>`,
      `<span class="pi-key pi-key-value">— eigenvalue error</span>`,
      `<span class="pi-key">- - bound tan θ₀ · rᵏ</span>`,
      `<span class="pi-key">··· ${pow10(-8)}</span>`,
    ].join("");
    const text = readoutText(r);
    const label = `Direction and eigenvalue error of power iteration against step k on a log scale, for r = ${num(r.ratio, 2)}. ${text.replace(/<[^>]+>/g, "")}`;
    return [
      `<figure class="pi" data-preset="${preset.id}">`,
      `<div class="pi-legend" aria-hidden="true">${legend}</div>`,
      chart(series, preset, label),
      `<p class="pi-readout">${text}</p>`,
      `<figcaption>Power iteration run at build time on a ${N} × ${N} symmetric matrix with eigenvalues 1, r = ${num(r.ratio, 2)}, and ${N - 2} more spread evenly over [−0.8r, 0.8r]. The eigenvalue error is |xₖᵀAxₖ − λ₁| / |λ₁| for unit xₖ.</figcaption>`,
      `</figure>`,
    ].join("");
  }
  const label = `Direction error of power iteration against step k on a log scale, for r = ${series.map((s) => num(s.run.ratio, 2)).join(", ")}: ${series
    .map((s) => `r = ${num(s.run.ratio, 2)} reaches ${pow10(-8)} ${s.run.stepsVector === null ? (s.run.ratio >= 1 ? "never" : `after more than ${preset.steps} steps`) : `after ${s.run.stepsVector} steps`}`)
    .join("; ")}.`;
  return [
    `<figure class="pi" data-preset="${preset.id}">`,
    `<div class="pi-legend" aria-hidden="true"><span class="pi-key">— measured sin θₖ</span><span class="pi-key">- - bound tan θ₀ · rᵏ, same color</span><span class="pi-key">··· ${pow10(-8)}</span></div>`,
    chart(series, preset, label),
    table(series, preset),
    `<figcaption>Power iteration run at build time on a ${N} × ${N} symmetric matrix with eigenvalues 1, r, and ${N - 2} more spread evenly over [−0.8r, 0.8r], once for each r in the table. The eigenvectors and the starting vector are random but the same in every run, so only r changes. The factor per step is the geometric mean over the steps where the error lies between 10⁻¹² and 10⁻³.</figcaption>`,
    `</figure>`,
  ].join("");
}
