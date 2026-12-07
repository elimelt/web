// Markup for the backpropagation-through-time figure. The build renders the
// whole figure from the preset, so the page shows a finished chart before any
// script runs; the client redraws the chart and the readout with the same
// functions when the reader moves a slider.

import { esc, num } from "../../shared/format";
import { DRIVE, FLOOR, N, T, presetById, relative, run, type Cell, type Params, type Preset, type Result } from "./model";

const W = 640;
const H = 260;
const M = { left: 52, right: 22, top: 12, bottom: 48 };
const LOG_TOP = 8;
const LOG_BOTTOM = Math.log10(FLOOR);
/** The distance the readout reports. */
export const K_READ = 50;

export const NAMES: Record<Cell, string> = { vanilla: "vanilla RNN", lstm: "LSTM", gru: "GRU" };

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const pow10 = (e: number): string => (e === 0 ? "1" : `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`);

/** 3.2 × 10⁻⁷, or a plain number between 0.01 and 100. */
export function sci(v: number): string {
  if (v >= 0.01 && v < 100) return num(v, v < 1 ? 3 : 1);
  const e = Math.floor(Math.log10(v));
  const m = v / 10 ** e;
  return `${num(m, 1)} × ${pow10(e)}`;
}

export const params = (rho: number, bias: number): Params => ({ rho, bias, drive: DRIVE });

export function chart(results: Result[], rho: number, showBound: boolean): string {
  const plotW = W - M.left - M.right;
  const plotH = H - M.top - M.bottom;
  const x = (k: number) => M.left + (k / T) * plotW;
  const y = (v: number) => {
    const l = Math.min(LOG_TOP, Math.max(LOG_BOTTOM, Math.log10(Math.max(v, FLOOR))));
    return M.top + ((LOG_TOP - l) / (LOG_TOP - LOG_BOTTOM)) * plotH;
  };
  const parts: string[] = [];
  for (let e = LOG_TOP; e >= LOG_BOTTOM; e -= 4) {
    parts.push(
      `<line class="bg-grid${e === 0 ? " bg-one" : ""}" x1="${M.left}" x2="${W - M.right}" y1="${y(10 ** e)}" y2="${y(10 ** e)}"/>`,
      `<text class="bg-tick" x="${M.left - 6}" y="${y(10 ** e) + 4}" text-anchor="end">${pow10(e)}</text>`,
    );
  }
  for (let k = 0; k <= T; k += 20) {
    parts.push(`<text class="bg-tick" x="${x(k)}" y="${H - M.bottom + 19}" text-anchor="middle">${k}</text>`);
  }
  parts.push(
    `<text class="bg-tick bg-axis" x="${W - M.right}" y="${H - 3}" text-anchor="end">steps back from the loss, k →</text>`,
    `<line class="bg-mark" x1="${x(K_READ)}" x2="${x(K_READ)}" y1="${M.top}" y2="${H - M.bottom}"/>`,
  );
  const path = (vals: number[]) => vals.map((v, k) => `${k ? "L" : "M"}${x(k).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  if (showBound) {
    const bound = Array.from({ length: T + 1 }, (_, k) => rho ** k);
    parts.push(`<path class="bg-line bg-bound" d="${path(bound)}"/>`);
  }
  for (const r of results) {
    const vals = r.norms.map((_, k) => relative(r, k));
    parts.push(`<path class="bg-line bg-${r.cell}" d="${path(vals)}"/>`);
  }
  const label = `Gradient norm against distance k on a log scale, at ρ = ${num(rho, 2)}. ${readoutText(results, rho, showBound).replace(/<[^>]+>/g, "")}`;
  return `<svg class="bg-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

export function readoutText(results: Result[], rho: number, showBound: boolean): string {
  const at = results.map((r) => `${NAMES[r.cell]} <strong>${sci(relative(r, K_READ))}</strong>`).join(", ");
  const lines = [`Gradient norm at k = ${K_READ}, relative to k = 0: ${at}.`];
  if (showBound) {
    const v = results[0];
    lines.push(
      `The bound is ρ<sup>${K_READ}</sup> = ${sci(rho ** K_READ)}. The mean tanh′ along the run is ${num(v.meanCarry, 2)}, and ${Math.round(100 * v.saturated)}% of unit-steps have |h| > 0.95.`,
    );
  } else {
    const carry = results.filter((r) => r.cell !== "vanilla").map((r) => `${NAMES[r.cell]} ${num(r.meanCarry, 2)}`).join(", ");
    lines.push(`Mean carry factor per step (f for the LSTM, 1 − z for the GRU): ${carry}.`);
  }
  return lines.join(" ");
}

export interface Props {
  preset?: string;
}

export function compute(preset: Preset, rho: number, bias: number): Result[] {
  return preset.cells.map((c) => run(c, params(rho, bias)));
}

/** The whole figure, rendered at build time from a preset. */
export function render(props: Props): string {
  const preset = presetById(props.preset);
  const gated = preset.cells.length > 1;
  const results = compute(preset, preset.rho, preset.bias);
  const legend = [
    ...preset.cells.map((c) => `<span class="bg-key bg-key-${c}">— ${NAMES[c]}</span>`),
    gated ? "" : `<span class="bg-key bg-key-bound">- - ρᵏ</span>`,
  ].join("");
  const sliders = [
    `<label class="bg-slider"><span>ρ, singular value of each recurrent matrix <output name="rho-out">${num(preset.rho, 2)}</output></span>`,
    `<input type="range" name="rho" min="0.5" max="3" step="0.05" value="${preset.rho}" aria-label="singular value of the recurrent weight matrices" disabled></label>`,
  ];
  if (gated) {
    sliders.push(
      `<label class="bg-slider"><span>carry-gate bias b <output name="bias-out">${num(preset.bias, 2)}</output></span>`,
      `<input type="range" name="bias" min="0" max="4" step="0.25" value="${preset.bias}" aria-label="carry-gate bias" disabled></label>`,
    );
  }
  const caption = gated
    ? `Simulation in your browser: untrained cells with ${N} units over ${T} steps, every recurrent matrix ρQ with Q random orthogonal, input drive of standard deviation ${DRIVE} on every pre-activation. The LSTM's forget gate has bias +b and the GRU's update gate −b, so at zero input both carry σ(b) of the old state. The y value is |∂L/∂sₜ| / |∂L/∂s_T| for L = w·h_T; the LSTM's state is (hₜ, cₜ). Gradients are computed by hand-written backpropagation through time and drawn between 10⁻¹² and 10⁸.`
    : `Simulation in your browser: an untrained tanh RNN with ${N} units over ${T} steps, recurrent matrix ρQ with Q random orthogonal (every singular value is ρ), input drive of standard deviation ${DRIVE}. The y value is |∂L/∂hₜ| / |∂L/∂h_T| for L = w·h_T, computed by hand-written backpropagation through time and drawn between 10⁻¹² and 10⁸.`;
  return [
    `<figure class="bg" data-preset="${preset.id}">`,
    `<div class="bg-controls">${sliders.join("")}</div>`,
    `<div class="bg-legend" aria-hidden="true">${legend}</div>`,
    `<div class="bg-plot" data-part="chart">${chart(results, preset.rho, !gated)}</div>`,
    `<p class="bg-readout" data-part="readout" aria-live="polite">${readoutText(results, preset.rho, !gated)}</p>`,
    `<figcaption>${caption}</figcaption>`,
    `</figure>`,
  ].join("");
}
