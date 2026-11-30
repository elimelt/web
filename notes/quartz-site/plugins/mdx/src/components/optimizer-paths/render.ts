// Markup for the optimizer paths figure. The build runs the preset's default
// method and draws both panels, so the page shows a finished figure before
// any script runs; the client redraws the path, the curve and the readout
// from the same functions when the reader changes a control.

import { esc, num } from "../../shared/format";
import {
  LEVEL_GAPS,
  MAX_STEPS,
  METHODS,
  TOL,
  boxFor,
  contour,
  grid,
  presetById,
  problem,
  run,
  sliderFromStep,
  stepFromSlider,
  type Box,
  type MethodId,
  type Preset,
  type Problem,
  type Run,
} from "./model";

const W = 320;
const H = 290;
const M = { left: 60, right: 10, top: 10, bottom: 42 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;
const NX = 48;

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pow10 = (e: number): string => (e === 0 ? "1" : `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`);

/** A number in plain or scientific form, for the readout. */
export function sci(v: number): string {
  if (v === 0) return "0";
  const e = Math.floor(Math.log10(Math.abs(v)));
  if (e >= -2 && e <= 3) return num(v, Math.max(0, 2 - e));
  const m = v / 10 ** e;
  return `${num(m, 1)} × ${pow10(e)}`;
}

/** Short tick label for a weight axis. */
function tick(v: number, span: number): string {
  const d = Math.max(0, -Math.floor(Math.log10(span / 4)));
  return num(v, Math.min(d, 4));
}

function niceTicks(lo: number, hi: number, count = 4): number[] {
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-12 * step; v += step) out.push(Math.abs(v) < 1e-12 * step ? 0 : v);
  return out;
}

export interface Surface {
  box: Box;
  /** Contour paths, drawn once per figure. */
  contours: string;
}

export function surface(p: Problem): Surface {
  const box = boxFor(p);
  const values = grid(p, box, NX, NX);
  const sx = PW / NX;
  const sy = PH / NX;
  const paths = LEVEL_GAPS.map((g) => {
    const seg = contour(values, NX, NX, p.fstar + g);
    let d = "";
    for (let k = 0; k < seg.length; k += 4) {
      d += `M${(M.left + seg[k] * sx).toFixed(1)} ${(M.top + PH - seg[k + 1] * sy).toFixed(1)}L${(M.left + seg[k + 2] * sx).toFixed(1)} ${(M.top + PH - seg[k + 3] * sy).toFixed(1)}`;
    }
    return `<path class="op-contour" d="${d}"/>`;
  });
  return { box, contours: paths.join("") };
}

const px = (box: Box, x: number) => M.left + ((x - box.x0) / (box.x1 - box.x0)) * PW;
const py = (box: Box, y: number) => M.top + PH - ((y - box.y0) / (box.y1 - box.y0)) * PH;

/** The optimizer's path over the contours: every iterate up to 300, then thinned. */
export function pathMarkup(box: Box, r: Run): string {
  const pts: string[] = [];
  const n = r.path.length / 2;
  const clamp = (v: number) => Math.max(-1e4, Math.min(1e4, v));
  for (let k = 0; k < n; k++) {
    if (k > 300 && k < n - 1 && k % Math.ceil(k / 300) !== 0) continue;
    pts.push(`${clamp(px(box, r.path[2 * k])).toFixed(1)} ${clamp(py(box, r.path[2 * k + 1])).toFixed(1)}`);
  }
  const dots = Math.min(n, 40);
  let marks = "";
  for (let k = 1; k < dots; k++) {
    marks += `<circle class="op-iter" cx="${clamp(px(box, r.path[2 * k])).toFixed(1)}" cy="${clamp(py(box, r.path[2 * k + 1])).toFixed(1)}" r="1.8"/>`;
  }
  return `<path class="op-path" d="M${pts.join("L")}"/>${marks}`;
}

export function surfaceSvg(p: Problem, preset: Preset, s: Surface, r: Run, clipId: string): string {
  const { box } = s;
  const parts: string[] = [
    `<defs><clipPath id="${clipId}"><rect x="${M.left}" y="${M.top}" width="${PW}" height="${PH}"/></clipPath></defs>`,
    `<rect class="op-plot-bg" x="${M.left}" y="${M.top}" width="${PW}" height="${PH}"/>`,
  ];
  for (const v of niceTicks(box.x0, box.x1)) {
    parts.push(`<text class="op-tick" x="${px(box, v).toFixed(1)}" y="${M.top + PH + 16}" text-anchor="middle">${tick(v, box.x1 - box.x0)}</text>`);
  }
  for (const v of niceTicks(box.y0, box.y1)) {
    parts.push(`<text class="op-tick" x="${M.left - 5}" y="${(py(box, v) + 4).toFixed(1)}" text-anchor="end">${tick(v, box.y1 - box.y0)}</text>`);
  }
  const [fa, fb] = preset.features;
  parts.push(
    `<text class="op-tick op-axis" x="${M.left + PW}" y="${H - 4}" text-anchor="end">w₁ (${esc(fa)}) →</text>`,
    `<text class="op-tick op-axis" x="${12}" y="${M.top}" text-anchor="end" transform="rotate(-90 12 ${M.top})">w₂ (${esc(fb)}) →</text>`,
    `<g clip-path="url(#${clipId})">${s.contours}<g data-part="path">${pathMarkup(box, r)}</g></g>`,
    `<circle class="op-start" cx="${px(box, 0).toFixed(1)}" cy="${py(box, 0).toFixed(1)}" r="3.5"/>`,
    `<path class="op-opt" d="M${px(box, p.wstar[0]) - 5} ${py(box, p.wstar[1]) - 5}l10 10m0 -10l-10 10"/>`,
  );
  return `<svg class="op-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Contours of the logistic loss over the two weights, with the optimizer's path from w = 0 (circle) toward the minimum (cross).">${parts.join("")}</svg>`;
}

const LOG_TOP = 0;
const LOG_BOTTOM = -13;
const LOG_X = Math.log10(MAX_STEPS);

export function curveSvg(r: Run): string {
  const x = (k: number) => M.left + (Math.log10(k) / LOG_X) * PW;
  const y = (g: number) => M.top + ((LOG_TOP - Math.log10(Math.max(g, 10 ** LOG_BOTTOM))) / (LOG_TOP - LOG_BOTTOM)) * PH;
  const parts: string[] = [`<rect class="op-plot-bg" x="${M.left}" y="${M.top}" width="${PW}" height="${PH}"/>`];
  for (const e of [0, -4, -8, -12]) {
    parts.push(
      `<line class="op-grid" x1="${M.left}" x2="${M.left + PW}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/>`,
      `<text class="op-tick" x="${M.left - 5}" y="${y(10 ** e) + 4}" text-anchor="end">${pow10(e)}</text>`,
    );
  }
  for (const e of [0, 1, 2, 3, 4]) {
    parts.push(`<text class="op-tick" x="${x(10 ** e).toFixed(1)}" y="${M.top + PH + 16}" text-anchor="middle">${pow10(e)}</text>`);
  }
  parts.push(
    `<line class="op-tol" x1="${M.left}" x2="${M.left + PW}" y1="${y(TOL)}" y2="${y(TOL)}"/>`,
    `<text class="op-tick op-axis" x="${M.left + PW}" y="${H - 4}" text-anchor="end">step k →</text>`,
    `<text class="op-tick op-axis" x="${12}" y="${M.top}" text-anchor="end" transform="rotate(-90 12 ${M.top})">f(wₖ) − f* →</text>`,
  );
  // Thin to about 400 points evenly spaced in log k.
  const pts: string[] = [];
  let last = -1;
  for (let k = 1; k < r.gaps.length; k++) {
    const xi = Math.round(x(k) * 2);
    if (xi === last && k < r.gaps.length - 1) continue;
    last = xi;
    pts.push(`${x(k).toFixed(1)} ${y(r.gaps[k]).toFixed(1)}`);
  }
  if (pts.length) parts.push(`<path class="op-curve" d="M${pts.join("L")}"/>`);
  return `<svg class="op-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Optimality gap f(w_k) − f* against step k, both on log scales, with the tolerance 10⁻⁶ dashed.">${parts.join("")}</svg>`;
}

export function stepLabel(method: MethodId, alpha: number, L: number): string {
  if (method === "newton") return "1, halved until f decreases";
  if (method === "adam") return `α = ${sci(alpha)}`;
  return `α = ${num(alpha * L, 2)} / L`;
}

export function readoutText(method: MethodId, r: Run): string {
  const name = METHODS.find((m) => m.id === method)?.label ?? method;
  if (r.diverged) return `${name} diverges at this step size: the loss grows past 10⁶.`;
  if (r.hit !== null) return `${name} reaches f − f* ≤ ${pow10(-6)} after <strong>${r.hit.toLocaleString("en-US")}</strong> steps.`;
  const n = r.gaps.length - 1;
  const last = r.gaps[n];
  // Not decreasing over the second half of the run: the iterates cycle.
  const stalled = last >= 0.99 * r.gaps[Math.floor(n / 2)];
  const tail = stalled ? ", and it has stopped decreasing: the iterates cycle around the minimum" : "";
  return `${name} has not reached ${pow10(-6)} after ${MAX_STEPS.toLocaleString("en-US")} steps; f − f* = <strong>${sci(last)}</strong>${tail}.`;
}

export function caption(preset: Preset, p: Problem): string {
  const [fa, fb] = preset.features;
  const units = preset.raw
    ? `centered but left in their original units (standard deviations 352 and 4.3), the same model as the standardized version in other coordinates`
    : `standardized to zero mean and unit variance`;
  return `Two-weight logistic regression, no intercept, on the 569 tumours of the Wisconsin breast cancer data. Features: ${esc(fa)} and ${esc(fb)}, ${units}. Contours are f* + 0.001, 0.003, …, 0.3; the condition number of the Hessian at the minimum is κ = ${num(p.kappa, p.kappa < 100 ? 1 : 0)}. Every run starts at w = 0 and is computed in your browser.`;
}

export interface Props {
  preset?: string;
  method?: string;
}

export function initialMethod(preset: Preset, attr?: string): MethodId {
  return (METHODS.find((m) => m.id === attr)?.id ?? preset.method) as MethodId;
}

export function defaultStep(preset: Preset, method: MethodId, L: number): number {
  return method === "adam" ? preset.adam : preset.stepL / L;
}

/** The whole figure, rendered at build time from a preset. */
export function render(props: Props): string {
  const preset = presetById(props.preset);
  const method = initialMethod(preset, props.method);
  const p = problem(preset);
  const alpha = defaultStep(preset, method, p.L);
  const beta = method === "heavy" || method === "nesterov" ? preset.beta : 0;
  const r = run(p, method, alpha, beta);
  const s = surface(p);
  const buttons = METHODS.map(
    (m) => `<button type="button" data-method="${m.id}" aria-pressed="${m.id === method}" disabled>${esc(m.label)}</button>`,
  ).join("");
  const usesBeta = method === "heavy" || method === "nesterov";
  return [
    `<figure class="op" data-preset="${preset.id}" data-method="${method}">`,
    `<div class="op-methods" role="group" aria-label="Optimizer">${buttons}</div>`,
    `<div class="op-sliders">`,
    `<label class="op-slider"><span>Step <output name="step-out">${stepLabel(method, alpha, p.L)}</output></span>`,
    `<input type="range" name="step" min="0" max="100" step="1" value="${method === "newton" ? 40 : sliderFromStep(method, alpha, p.L)}" aria-label="step size" disabled></label>`,
    `<label class="op-slider${usesBeta ? "" : " op-off"}"><span>Momentum β <output name="beta-out">${usesBeta ? num(preset.beta, 2) : "not used"}</output></span>`,
    `<input type="range" name="beta" min="0" max="0.99" step="0.01" value="${preset.beta}" aria-label="momentum" disabled></label>`,
    `</div>`,
    `<div class="op-panels">`,
    // Copies of one preset share a clip id; their clip rectangles are identical.
    `<div class="op-panel" data-part="surface">${surfaceSvg(p, preset, s, r, `op-clip-${preset.id}`)}</div>`,
    `<div class="op-panel" data-part="curve">${curveSvg(r)}</div>`,
    `</div>`,
    `<p class="op-readout" data-part="readout" aria-live="polite">${readoutText(method, r)}</p>`,
    `<figcaption>${caption(preset, p)}</figcaption>`,
    `</figure>`,
  ].join("");
}
