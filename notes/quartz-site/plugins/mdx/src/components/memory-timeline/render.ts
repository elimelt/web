// Markup for the memory timeline: a stacked area of live bytes by category
// over the events of one recorded training step, phase bands above it, the
// peak marked, and a cursor whose readout names the operation and the bytes
// alive in each category. The build renders the finished figure with its
// controls disabled; client.ts redraws on a change of shape, mode or cursor.

import { esc, num } from "../../shared/format";
import {
  analyticActivations,
  CAT_NAMES,
  CATS,
  MODES,
  nearest,
  phaseSpans,
  run,
  SHAPES,
  stackBytes,
  yMax,
  type Mode,
  type Run,
  type Shape,
} from "./model";

export interface Props {
  shape?: string;
  mode?: string;
  caption?: string;
}

export interface State {
  shape: Shape;
  mode: Mode;
  cursor: number; // event index
}

const W = 680;
const H = 290;
const M = { l: 46, r: 10, t: 24, b: 26 };
const PW = W - M.l - M.r;
const PH = H - M.t - M.b;

const MODE_NAMES: Record<Mode, string> = { none: "No checkpointing", selective: "Selective", full: "Full" };
const PHASE_NAMES: Record<string, string> = { zero_grad: "zero_grad", forward: "forward", backward: "backward", optimizer: "Adam step" };

export const shapeName = (sh: Shape) => {
  const r = run(sh, "none");
  return `b = ${r.b}, s = ${r.s}`;
};

const mib = (bytes: number, digits = 1) => num(bytes / 2 ** 20, digits);

export function stateFrom(props: Props): State {
  const shape = (SHAPES as string[]).includes(props.shape ?? "") ? (props.shape as Shape) : "long";
  const mode = (MODES as string[]).includes(props.mode ?? "") ? (props.mode as Mode) : "none";
  return { shape, mode, cursor: run(shape, mode).peakIndex };
}

function niceStep(max: number): number {
  const raw = max / 5;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= raw) ?? 10 * p;
}

export function chartSvg(s: State): string {
  const r = run(s.shape, s.mode);
  const ymaxBytes = yMax(s.shape) * 1.06;
  const x = (ev: number) => M.l + (ev / Math.max(1, r.events - 1)) * PW;
  const y = (bytes: number) => M.t + PH - (bytes / ymaxBytes) * PH;
  const parts: string[] = [];
  // Phase bands.
  for (const sp of phaseSpans(r)) {
    const x0 = x(sp.start);
    const x1 = x(sp.end);
    parts.push(`<rect class="mt-band mt-band-${sp.phase}" x="${x0.toFixed(1)}" y="${M.t - 18}" width="${Math.max(0, x1 - x0).toFixed(1)}" height="14"/>`);
    if (x1 - x0 > 54) parts.push(`<text class="mt-band-label" x="${((x0 + x1) / 2).toFixed(1)}" y="${M.t - 7.5}" text-anchor="middle">${esc(PHASE_NAMES[sp.phase] ?? sp.phase)}</text>`);
  }
  // Y grid and labels (MiB).
  const stepMiB = niceStep(ymaxBytes / 2 ** 20);
  for (let v = 0; v * 2 ** 20 <= ymaxBytes; v += stepMiB) {
    const yy = y(v * 2 ** 20).toFixed(1);
    parts.push(`<line class="mt-grid" x1="${M.l}" x2="${W - M.r}" y1="${yy}" y2="${yy}"/>`);
    parts.push(`<text class="mt-tick" x="${M.l - 5}" y="${(+yy + 3.5).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  parts.push(`<text class="mt-tick" x="${M.l - 5}" y="${M.t - 7.5}" text-anchor="end">MiB</text>`);
  // Stacked areas, bottom category first.
  const cum = r.points.map(() => 0);
  for (let c = 0; c < CATS.length; c++) {
    const lower = cum.slice();
    r.points.forEach((p, i) => (cum[i] += p.kib[c] * 1024));
    if (r.points.every((p) => p.kib[c] === 0)) continue;
    const top = r.points.map((p, i) => `${x(p.event).toFixed(1)},${y(cum[i]).toFixed(1)}`);
    const bot = r.points.map((p, i) => `${x(p.event).toFixed(1)},${y(lower[i]).toFixed(1)}`).reverse();
    parts.push(`<polygon class="mt-area mt-${CATS[c]}" points="${top.join(" ")} ${bot.join(" ")}"><title>${esc(CAT_NAMES[CATS[c]])}</title></polygon>`);
  }
  // End of the forward pass and the peak.
  const xe = x(r.endForward).toFixed(1);
  parts.push(`<line class="mt-ef" x1="${xe}" x2="${xe}" y1="${M.t}" y2="${M.t + PH}"/>`);
  const xp = x(r.peakIndex);
  const yp = y(r.peak);
  const anchor = xp > W - 150 ? "end" : xp < M.l + 100 ? "start" : "middle";
  parts.push(`<circle class="mt-peak" cx="${xp.toFixed(1)}" cy="${yp.toFixed(1)}" r="4"/>`);
  parts.push(`<text class="mt-peak-label" x="${(xp + (anchor === "end" ? -7 : anchor === "start" ? 7 : 0)).toFixed(1)}" y="${(yp - 8).toFixed(1)}" text-anchor="${anchor}">peak ${mib(r.peak)} MiB</text>`);
  // Cursor.
  const xc = x(nearest(r, s.cursor).event).toFixed(1);
  parts.push(`<line class="mt-cursor" data-part="cursor" x1="${xc}" x2="${xc}" y1="${M.t - 18}" y2="${M.t + PH}"/>`);
  // X axis.
  parts.push(`<line class="mt-axis" x1="${M.l}" x2="${W - M.r}" y1="${M.t + PH}" y2="${M.t + PH}"/>`);
  parts.push(`<text class="mt-tick" x="${M.l}" y="${H - 8}">event 0</text>`);
  parts.push(`<text class="mt-tick" x="${W - M.r}" y="${H - 8}" text-anchor="end">event ${r.events - 1} (one per operation or free)</text>`);
  const label = `Live tensor memory over one training step, ${shapeName(s.shape)}, ${MODE_NAMES[s.mode].toLowerCase()}: peak ${mib(r.peak)} MiB during ${PHASE_NAMES[r.points.find((p) => p.event === r.peakIndex)?.phase ?? ""] ?? ""}.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}" data-part="svg">${parts.join("")}</svg>`;
}

export function readoutHtml(s: State): string {
  const r = run(s.shape, s.mode);
  const p = nearest(r, s.cursor);
  const where =
    p.phase === "forward"
      ? `forward, ${p.layer >= 0 && p.label !== "embedding" && !/final|output|cross/.test(p.label) ? `layer ${p.layer + 1}, ` : ""}${p.label}`
      : p.phase === "backward"
        ? `backward, ${p.recomputing ? `recomputing layer ${p.layer + 1}, ${p.label}` : `${p.layer >= 0 ? `layer ${p.layer + 1}, ` : ""}${p.label}`}`
        : PHASE_NAMES[p.phase] ?? p.phase;
  const rows = CATS.map(
    (c, i) =>
      `<li class="${p.kib[i] ? "" : "mt-zero"}"><span class="mt-key mt-${c}"></span>${esc(CAT_NAMES[c])} <b>${num(p.kib[i] / 1024, 1)}</b></li>`,
  ).join("");
  return `<p class="mt-where">Event ${p.event} of ${r.events}: ${esc(where)} <code>${esc(p.op)}</code>. Live: <b>${mib(p.total)} MiB</b>${p.event === r.peakIndex ? " (the peak)" : ""}.</p><ul class="mt-legend">${rows}</ul>`;
}

export function summaryHtml(s: State): string {
  const r = run(s.shape, s.mode);
  const pk = r.points.find((p) => p.event === r.peakIndex);
  const formula = analyticActivations(s.mode, r.b, r.s);
  return `Peak ${mib(r.peak, 2)} MiB during the ${esc(PHASE_NAMES[pk?.phase ?? ""] ?? "")}${pk?.phase === "backward" ? ` (${esc(pk.label)})` : ""}. Forward-created tensors alive when the forward pass ends (dashed line): ${mib(r.actEndForward, 2)} MiB recorded, ${mib(formula, 2)} MiB from the per-operation formula.`;
}

function buttons(name: string, values: string[], labels: string[], chosen: string): string {
  return `<span class="mt-group" role="group">${values
    .map((v, i) => `<button type="button" name="${name}" value="${v}" aria-pressed="${v === chosen}" disabled>${esc(labels[i])}</button>`)
    .join("")}</span>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const r = run(s.shape, s.mode);
  return `<figure class="mt" data-state="${esc(JSON.stringify(s))}">
<div class="mt-controls">
${buttons("mode", MODES, MODES.map((m) => MODE_NAMES[m]), s.mode)}
${buttons("shape", SHAPES, SHAPES.map(shapeName), s.shape)}
</div>
<div class="mt-chart" data-part="chart">${chartSvg(s)}</div>
<label class="mt-slider"><span>Cursor</span><input type="range" name="cursor" min="0" max="${r.events - 1}" step="1" value="${s.cursor}" disabled></label>
<div class="mt-readout" data-part="readout">${readoutHtml(s)}</div>
<p class="mt-summary" data-part="summary">${summaryHtml(s)}</p>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
