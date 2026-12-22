// Markup for the checkpoint picker. The build renders the figure with four
// equal segments; the client redraws the same parts as the reader marks
// layers. The memory chart is drawn twice, for the page column and for a
// phone, and CSS shows one, so its text stays readable at both widths.

import { esc, num } from "../../shared/format";
import { ALPHA, BETA, best, curve, DATA, L, MiB, summarize, uniform, type Marks, type Summary } from "./model";

const mib = (b: number, d = 1) => num(b / MiB, d);

export interface Geo {
  W: number;
  H: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const GEOS: Record<"wide" | "narrow", Geo> = {
  wide: { W: 420, H: 372, left: 44, right: 10, top: 14, bottom: 46 },
  narrow: { W: 360, H: 250, left: 40, right: 8, top: 14, bottom: 44 },
};

/** Steps on the x axis: 16 forward, at most 16 recomputed, 16 backward. */
const X_STEPS = 3 * L;
const Y_MAX = 340 * MiB;

function role(marks: Marks, s: Summary, l: number): "stored" | "kept" | "recomputed" {
  if (l < s.prefix) return "stored";
  return marks[l] ? "kept" : "recomputed";
}

export function stack(marks: Marks, disabled: boolean): string {
  const s = summarize(marks);
  const segOf: number[] = new Array(L).fill(-1);
  s.segs.forEach((g, j) => {
    for (let l = g.start; l < g.end; l++) segOf[l] = j;
  });
  const items: string[] = [];
  for (let l = L - 1; l >= 0; l--) {
    const r = role(marks, s, l);
    const what = r === "kept" ? "input kept" : r === "stored" ? "stored" : "recomputed";
    const seg = segOf[l] >= 0 ? ` data-seg="${segOf[l] % 2}"` : "";
    items.push(
      `<button type="button" class="ckp-layer ckp-${r}" name="layer" value="${l}" aria-pressed="${marks[l]}"${seg}${disabled ? " disabled" : ""} aria-label="Layer ${l + 1}: ${what}. Press to ${marks[l] ? "remove its" : "make it a"} checkpoint.">`,
      `<span class="ckp-ln">${l + 1}</span><span class="ckp-what">${what}</span></button>`,
    );
  }
  return items.join("");
}

export function chart(marks: Marks, g: Geo): string {
  const c = curve(marks);
  const s = summarize(marks);
  const pw = g.W - g.left - g.right;
  const ph = g.H - g.top - g.bottom;
  const xOf = (i: number) => g.left + (i / X_STEPS) * pw;
  const yOf = (b: number) => g.top + ph - (b / Y_MAX) * ph;
  const parts: string[] = [];
  for (let m = 0; m <= 300; m += 100) {
    const y = yOf(m * MiB);
    parts.push(
      `<line class="ckp-grid" x1="${g.left}" x2="${g.W - g.right}" y1="${y}" y2="${y}"/>`,
      `<text class="ckp-tick" x="${g.left - 5}" y="${y + 4}" text-anchor="end">${m}</text>`,
    );
  }
  parts.push(`<text class="ckp-tick" x="${g.left - 5}" y="${g.top - 3}" text-anchor="end">MiB</text>`);
  // Phase strip under the plot, one cell per step.
  const stripY = g.top + ph + 6;
  c.forEach((st, i) => {
    parts.push(`<rect class="ckp-ph ckp-ph-${st.phase}" x="${xOf(i) + 0.3}" y="${stripY}" width="${Math.max(0.4, xOf(i + 1) - xOf(i) - 0.6)}" height="7"/>`);
  });
  const fwdEnd = xOf(L);
  parts.push(
    `<line class="ckp-split" x1="${fwdEnd}" x2="${fwdEnd}" y1="${g.top}" y2="${stripY + 7}"/>`,
    `<text class="ckp-tick" x="${(g.left + fwdEnd) / 2}" y="${stripY + 22}" text-anchor="middle">forward</text>`,
    `<text class="ckp-tick" x="${(fwdEnd + xOf(c.length)) / 2}" y="${stripY + 22}" text-anchor="middle">backward${s.recomputed ? `, ${s.recomputed} layers recomputed` : ""}</text>`,
  );
  // The area of live activation bytes.
  const pts = [`${xOf(0)},${yOf(0)}`, ...c.map((st, i) => `${xOf(i + 1)},${yOf(st.bytes)}`)];
  parts.push(`<polygon class="ckp-area" points="${pts.join(" ")} ${xOf(c.length)},${yOf(0)}"/>`, `<polyline class="ckp-line" points="${pts.join(" ")}"/>`);
  // The lowest peak with the same number of checkpoints.
  if (s.checkpoints > 0) {
    const b = best(s.checkpoints);
    const y = yOf(b.peak);
    parts.push(
      `<line class="ckp-best" x1="${g.left}" x2="${g.W - g.right}" y1="${y}" y2="${y}"/>`,
      `<text class="ckp-bestlabel" x="${g.left + 4}" y="${y - 5}">lowest with ${s.checkpoints}: ${mib(b.peak)}</text>`,
    );
  }
  const px = xOf(s.peakStep + 1);
  const py = yOf(s.peak);
  const anchor = px > g.left + pw * 0.6 ? "end" : "start";
  parts.push(
    `<circle class="ckp-peak" cx="${px}" cy="${py}" r="4"/>`,
    `<text class="ckp-peaklabel" x="${px + (anchor === "end" ? -7 : 7)}" y="${py - 7}" text-anchor="${anchor}">peak ${mib(s.peak)} MiB</text>`,
  );
  const aria = `Live activation memory over one forward and backward pass. Peak ${mib(s.peak)} MiB with ${s.checkpoints} checkpoint${s.checkpoints === 1 ? "" : "s"}; ${s.recomputed} layers recomputed.`;
  return `<svg class="ckp-chart" viewBox="0 0 ${g.W} ${g.H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export function readout(marks: Marks): string {
  const s = summarize(marks);
  if (!s.checkpoints) {
    return `<p>No checkpoints: every layer stores its ${mib(ALPHA, 2)} MiB of activations, and the peak, ${mib(s.peak)} MiB, falls at the end of the forward pass. Nothing is recomputed.</p>`;
  }
  const lens = s.segs.map((g) => g.end - g.start);
  const at = s.segs.findIndex((g, j) => s.prefix * ALPHA + (j + 1) * BETA + (g.end - g.start) * ALPHA === s.peak);
  const b = best(s.checkpoints);
  const prefix = s.prefix ? `${s.prefix} unmarked layer${s.prefix === 1 ? "" : "s"} below the first checkpoint store${s.prefix === 1 ? "s" : ""} ${mib(s.prefix * ALPHA)} MiB throughout. ` : "";
  return [
    `<p><strong>${s.checkpoints} checkpoint${s.checkpoints === 1 ? "" : "s"}</strong>, segments of ${lens.join(", ")} layer${lens.length === 1 && lens[0] === 1 ? "" : "s"}. ${prefix}The peak, <strong>${mib(s.peak)} MiB</strong>, comes while segment ${at + 1} (${lens[at]} layer${lens[at] === 1 ? "" : "s"}) is rebuilt with ${at + 1} segment input${at === 0 ? "" : "s"} still held.</p>`,
    `<p>Recomputation reruns ${s.recomputed} of ${L} layers, ${num((100 * s.recomputed) / L, 0)}% of the blocks' forward pass. The lowest peak with ${s.checkpoints} checkpoint${s.checkpoints === 1 ? "" : "s"} is ${mib(b.peak)} MiB.</p>`,
  ].join("");
}

export function table(marks: Marks, disabled: boolean): string {
  const rows = DATA.rows
    .map((r) => {
      const on = uniform(r.k).every((v, i) => v === marks[i]);
      const label = r.k === 0 ? "none" : `${r.k}`;
      return `<tr><td><button type="button" name="uniform" value="${r.k}" aria-pressed="${on}"${disabled ? " disabled" : ""}>${label}</button></td><td>${mib(r.model, 2)}</td><td>${mib(r.peak, 2)}</td></tr>`;
    })
    .join("");
  return `<table class="ckp-table"><thead><tr><th scope="col">Equal segments</th><th scope="col">Model peak (MiB)</th><th scope="col">Measured peak (MiB)</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function body(marks: Marks, disabled: boolean): string {
  const s = summarize(marks);
  return [
    `<div class="ckp-main">`,
    `<div class="ckp-stackwrap"><div class="ckp-head">Layer (input at the bottom)</div><div class="ckp-stack" role="group" aria-label="Layers 1 to ${L}; press a layer to toggle it as a checkpoint">${stack(marks, disabled)}</div></div>`,
    `<div class="ckp-plot"><div class="ckp-wide">${chart(marks, GEOS.wide)}</div><div class="ckp-narrow">${chart(marks, GEOS.narrow)}</div></div>`,
    `</div>`,
    `<div class="ckp-actions"><button type="button" name="best" value="${s.checkpoints}"${disabled || !s.checkpoints ? " disabled" : ""}>Move these ${s.checkpoints || ""} checkpoint${s.checkpoints === 1 ? "" : "s"} to the best layers</button><button type="button" name="clear"${disabled ? " disabled" : ""}>Clear</button></div>`,
    `<div class="ckp-readout" aria-live="polite">${readout(marks)}</div>`,
    table(marks, disabled),
  ].join("");
}

export interface Props {
  k?: number | string;
}

export function initialMarks(k: number | string | undefined): Marks {
  const n = Number(k ?? 4);
  return [0, 1, 2, 4, 8, 16].includes(n) ? uniform(n) : uniform(4);
}

export function render(props: Props): string {
  const k = Number(props.k ?? 4);
  const marks = initialMarks(k);
  return [
    `<figure class="ckp" data-k="${[0, 1, 2, 4, 8, 16].includes(k) ? k : 4}">`,
    `<div data-part="body">${body(marks, true)}</div>`,
    `<figcaption>Press a layer to make it a checkpoint: its input (β = ${mib(BETA, 2)} MiB) is kept, and its segment, up to the next checkpoint, is recomputed in the backward pass. Layers below the first checkpoint store their activations (α = ${mib(ALPHA, 2)} MiB each). The curve is the segment model computed from these two recorded sizes of the 16-layer BF16 model, not a measurement. The table's measured peaks, for equal segments only, include ${mib(DATA.rows[1].peak - DATA.rows[1].model, 2)} MiB of loss-head tensors and backward transients that the model leaves out (${mib(DATA.rows[0].peak - DATA.rows[0].model, 2)} MiB without checkpointing).</figcaption>`,
    `</figure>`,
  ].join("");
}
