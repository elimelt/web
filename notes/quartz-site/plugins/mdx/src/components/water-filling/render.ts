// Markup for the water-filling figure. The build renders the default
// channels, so the page shows a finished figure before any script runs; the
// client redraws the chart and the readout from the same functions.

import { esc, num } from "../../shared/format";
import { ALPHA_MAX, ALPHA_MIN, BUDGET_MAX, BUDGET_MIN, DEFAULT_ALPHA, DEFAULT_BUDGET, waterfill, type Solution } from "./model";

const W = 640;
const H = 310;
// The bottom margin holds two label rows under each bar.
const M = { left: 40, right: 12, top: 18, bottom: 64 };
const Y_MAX = 2.8;
const SUB = ["₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈"];

const plotW = W - M.left - M.right;
const plotH = H - M.top - M.bottom;
const y = (v: number) => M.top + (1 - v / Y_MAX) * plotH;

/** Converts a y coordinate in the SVG back to a noise level. */
export const alphaAt = (svgY: number): number => (1 - (svgY - M.top) / plotH) * Y_MAX;

export function chart(alpha: number[], s: Solution, interactive = false): string {
  const n = alpha.length;
  const col = plotW / n;
  const bw = Math.min(90, col * 0.6);
  const parts: string[] = [];
  for (let t = 0; t <= Y_MAX; t += 0.5) {
    parts.push(
      `<line class="wf-grid" x1="${M.left}" x2="${W - M.right}" y1="${y(t)}" y2="${y(t)}"/>`,
      `<text class="wf-tick" x="${M.left - 6}" y="${y(t) + 4}" text-anchor="end">${num(t, 1)}</text>`,
    );
  }
  for (let i = 0; i < n; i++) {
    const cx = M.left + col * (i + 0.5);
    const x0 = cx - bw / 2;
    const a = alpha[i];
    const focus = interactive
      ? ` tabindex="0" role="slider" aria-orientation="vertical" aria-label="noise level of channel ${i + 1}" aria-valuemin="${ALPHA_MIN}" aria-valuemax="${ALPHA_MAX}" aria-valuenow="${a.toFixed(2)}"`
      : "";
    const water = s.x[i] > 0 ? `<rect class="wf-water" x="${x0}" y="${y(s.level)}" width="${bw}" height="${y(a) - y(s.level)}"/>` : "";
    const second =
      s.x[i] > 0
        ? `<text class="wf-label wf-wet" x="${cx}" y="${H - M.bottom + 50}" text-anchor="middle">x = ${num(s.x[i], 2)}</text>`
        : `<text class="wf-label wf-dry" x="${cx}" y="${H - M.bottom + 50}" text-anchor="middle">λ = ${num(s.lambda[i], 3)}</text>`;
    parts.push(
      `<g class="wf-bar" data-index="${i}"${focus}>`,
      `<rect class="wf-hit" x="${cx - col / 2}" y="${M.top}" width="${col}" height="${plotH}"/>`,
      `<rect class="wf-ground" x="${x0}" y="${y(a)}" width="${bw}" height="${y(0) - y(a)}"/>`,
      water,
      `<line class="wf-handle" x1="${x0}" x2="${x0 + bw}" y1="${y(a)}" y2="${y(a)}"/>`,
      `<text class="wf-label" x="${cx}" y="${H - M.bottom + 24}" text-anchor="middle">α${SUB[i]} = ${num(a, 2)}</text>`,
      second,
      `</g>`,
    );
  }
  const ly = y(s.level);
  parts.push(
    `<line class="wf-level" x1="${M.left}" x2="${W - M.right}" y1="${ly}" y2="${ly}"/>`,
    `<text class="wf-tick wf-level-label" x="${W - M.right}" y="${Math.max(M.top + 12, ly - 7)}" text-anchor="end">1/ν* = ${num(s.level, 3)}</text>`,
  );
  const label = `Water-filling with noise levels ${alpha.map((a) => num(a, 2)).join(", ")}. ${readoutText(alpha, s)}`;
  return `<svg class="wf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label.replace(/<[^>]*>/g, ""))}">${parts.join("")}</svg>`;
}

export function readoutText(alpha: number[], s: Solution): string {
  const wet = alpha.map((_, i) => i + 1).filter((i) => s.x[i - 1] > 0);
  const list = (ids: number[]) => ids.map((i) => `${i}`).join(", ");
  const dry = alpha.length - wet.length;
  return [
    `Water level 1/ν* = <strong>${num(s.level, 3)}</strong>, so ν* = ${num(s.nu, 3)}.`,
    dry === 0
      ? `Every channel receives power, so every λᵢ = 0.`
      : `Channel${wet.length > 1 ? "s" : ""} ${list(wet)} receive${wet.length > 1 ? "" : "s"} power with λᵢ = 0; the ${dry} dry channel${dry > 1 ? "s have" : " has"} λᵢ = ν* − 1/αᵢ ≥ 0.`,
    `The optimal value Σ log(αᵢ + xᵢ) = ${num(s.value, 3)}.`,
  ].join(" ");
}

export const budgetLabel = (b: number): string => num(b, 2);

/** The whole figure, rendered at build time with the note's four channels. */
export function render(): string {
  const s = waterfill(DEFAULT_ALPHA, DEFAULT_BUDGET);
  return [
    `<figure class="wf">`,
    `<div class="wf-controls">`,
    `<label class="wf-slider"><span>Power budget <output name="budget-out">${budgetLabel(DEFAULT_BUDGET)}</output></span>`,
    `<input type="range" name="budget" min="${BUDGET_MIN}" max="${BUDGET_MAX}" step="0.05" value="${DEFAULT_BUDGET}" aria-label="power budget" disabled></label>`,
    `<button type="button" name="reset" disabled>Reset</button>`,
    `</div>`,
    `<div class="wf-plot" data-part="chart">${chart(DEFAULT_ALPHA, s)}</div>`,
    `<p class="wf-readout" data-part="readout" aria-live="polite">${readoutText(DEFAULT_ALPHA, s)}</p>`,
    `<figcaption>The KKT solution of the water-filling problem, computed in your browser. Gray bars are the noise levels αᵢ and blue is the power xᵢ each channel receives; a dry channel shows its multiplier λᵢ. Drag a bar, or focus it and press the arrow keys, to change its noise level.</figcaption>`,
    `</figure>`,
  ].join("");
}
