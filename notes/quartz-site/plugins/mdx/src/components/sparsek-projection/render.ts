// Markup for the SparseK projection figure: the 16 scores of one attention
// row as draggable bars, the threshold tau and tau + 1 that the projection
// sets, the resulting mask under them, and the keys one query attends to
// with a sliding window. Both a desktop and a phone drawing are rendered,
// and CSS shows one.

import { esc, num } from "../../shared/format";
import { HEAD, KEYS, LAYER, N, RECORDED, ROW, Z_MAX, Z_MIN, attended, project, type Projection } from "./model";

export interface State {
  z: number[];
  k: number;
  w: number;
  /** The key whose score was last moved, for the readout. */
  focus: number | null;
}

export const K_DEFAULT = 4;
export const W_DEFAULT = 3;

export function initialState(props: { k?: number | string; w?: number | string } = {}): State {
  const k = Math.min(N - 1, Math.max(1, Math.round(Number(props.k ?? K_DEFAULT)) || K_DEFAULT));
  const w = Math.min(N, Math.max(0, Math.round(Number(props.w ?? W_DEFAULT))));
  return { z: [...RECORDED], k, w: Number.isFinite(w) ? w : W_DEFAULT, focus: null };
}

export const WIDTHS = [640, 360] as const;
export interface Geo {
  W: number;
  left: number;
  col: number;
  zTop: number;
  zBot: number;
  mTop: number;
  mBot: number;
  keyY: number;
  stripY: number;
  H: number;
}

export function geo(W: number): Geo {
  const left = W > 500 ? 44 : 30;
  const right = W > 500 ? 34 : 22;
  const col = (W - left - right) / N;
  const zTop = 16;
  const zBot = W > 500 ? 196 : 186;
  const mTop = zBot + 22;
  const mBot = mTop + 52;
  const keyY = mBot + 18;
  const stripY = keyY + 18;
  return { W, left, col, zTop, zBot, mTop, mBot, keyY, stripY, H: stripY + 34 };
}

export const yZ = (g: Geo, z: number): number => g.zTop + ((Z_MAX - Math.max(Z_MIN, Math.min(Z_MAX, z))) / (Z_MAX - Z_MIN)) * (g.zBot - g.zTop);
export const zAtY = (g: Geo, y: number): number => Z_MAX - ((y - g.zTop) / (g.zBot - g.zTop)) * (Z_MAX - Z_MIN);
const yM = (g: Geo, m: number): number => g.mBot - m * (g.mBot - g.mTop);
const cx = (g: Geo, i: number): number => g.left + g.col * (i + 0.5);
const keyText = (c: string): string => (c === " " ? "␣" : c);
const f2 = (v: number): string => num(v, 2);

export function svg(s: State, W: number, p: Projection = project(s.z, s.k)): string {
  const g = geo(W);
  const narrow = W < 500;
  const out: string[] = [];
  const x0 = g.left;
  const x1 = W - (narrow ? 22 : 34);
  // Score axis.
  for (let z = Z_MIN; z <= Z_MAX; z += narrow ? 2 : 1) {
    const y = yZ(g, z);
    out.push(`<line class="sparsek-projection-grid" x1="${x0}" x2="${x1}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="sparsek-projection-lab" x="${x0 - 5}" y="${y + 3.5}" text-anchor="end">${num(z, 0)}</text>`);
  }
  out.push(`<text class="sparsek-projection-lab sparsek-projection-var" x="3" y="${(g.zTop + g.zBot) / 2 + 4}">z</text>`);
  // The band tau .. tau + 1, where the mask is fractional.
  const yt = yZ(g, p.tau);
  const yt1 = yZ(g, p.tau + 1);
  out.push(`<rect class="sparsek-projection-band" x="${x0}" y="${yt1}" width="${x1 - x0}" height="${Math.max(0, yt - yt1)}"/>`);
  // Bars and handles.
  const frac = new Set(p.fractional);
  const ones = new Set(p.ones);
  for (let i = 0; i < N; i++) {
    const x = cx(g, i);
    const bw = g.col * 0.56;
    const y = yZ(g, s.z[i]);
    const cls = frac.has(i) ? " sparsek-projection-frac" : ones.has(i) ? " sparsek-projection-one" : "";
    out.push(`<rect class="sparsek-projection-bar${cls}" x="${x - bw / 2}" y="${y}" width="${bw}" height="${g.zBot - y}"/>`);
    out.push(
      `<g class="sparsek-projection-handle${s.focus === i ? " sparsek-projection-focus" : ""}" data-key="${i}" tabindex="0" role="slider" aria-label="Score of key ${i + 1} (${esc(keyText(KEYS[i]))})" aria-valuemin="${Z_MIN}" aria-valuemax="${Z_MAX}" aria-valuenow="${s.z[i].toFixed(2)}" aria-valuetext="z ${f2(s.z[i])}, mask ${f2(p.m[i])}">`,
      `<rect class="sparsek-projection-hit" x="${x - g.col / 2}" y="${g.zTop - 8}" width="${g.col}" height="${g.zBot - g.zTop + 16}"/>`,
      `<rect class="sparsek-projection-knob" x="${x - bw / 2 - 2}" y="${y - 4}" width="${bw + 4}" height="8" rx="3"/>`,
      `</g>`,
    );
  }
  // Threshold lines, drawn over the bars.
  out.push(`<line class="sparsek-projection-tau" x1="${x0}" x2="${x1}" y1="${yt}" y2="${yt}"/>`);
  out.push(`<line class="sparsek-projection-tau1" x1="${x0}" x2="${x1}" y1="${yt1}" y2="${yt1}"/>`);
  out.push(`<text class="sparsek-projection-taulab" x="${x1 + 3}" y="${yt + 4}">τ</text>`);
  out.push(`<text class="sparsek-projection-taulab" x="${x1 + 3}" y="${yt1 + 4}">τ+1</text>`);
  // Mask panel.
  out.push(`<line class="sparsek-projection-axis" x1="${x0}" x2="${x1}" y1="${g.mBot}" y2="${g.mBot}"/>`);
  out.push(`<line class="sparsek-projection-grid" x1="${x0}" x2="${x1}" y1="${g.mTop}" y2="${g.mTop}"/>`);
  out.push(`<text class="sparsek-projection-lab" x="${x0 - 5}" y="${g.mTop + 3.5}" text-anchor="end">1</text>`);
  out.push(`<text class="sparsek-projection-lab" x="${x0 - 5}" y="${g.mBot + 3.5}" text-anchor="end">0</text>`);
  out.push(`<text class="sparsek-projection-lab sparsek-projection-var" x="3" y="${(g.mTop + g.mBot) / 2 + 4}">m</text>`);
  for (let i = 0; i < N; i++) {
    if (p.m[i] <= 0) continue;
    const x = cx(g, i);
    const bw = g.col * 0.56;
    const cls = frac.has(i) ? "sparsek-projection-frac" : "sparsek-projection-one";
    out.push(`<rect class="sparsek-projection-mbar ${cls}" x="${x - bw / 2}" y="${yM(g, p.m[i])}" width="${bw}" height="${g.mBot - yM(g, p.m[i])}"/>`);
    if (frac.has(i) && !narrow) out.push(`<text class="sparsek-projection-mval" x="${x}" y="${yM(g, p.m[i]) - 3}" text-anchor="middle">${num(p.m[i], 2).replace(/^0/, "")}</text>`);
  }
  // Keys, and the attended strip.
  const a = attended(p, s.w, N);
  out.push(`<text class="sparsek-projection-lab" x="${x0 - 5}" y="${g.keyY + 4}" text-anchor="end">key</text>`);
  out.push(`<text class="sparsek-projection-lab" x="${x0 - 5}" y="${g.stripY + 14}" text-anchor="end">${narrow ? "att." : "attends"}</text>`);
  for (let i = 0; i < N; i++) {
    const x = cx(g, i);
    out.push(`<text class="sparsek-projection-key" x="${x}" y="${g.keyY + 4}" text-anchor="middle">${esc(keyText(KEYS[i]))}</text>`);
    const cls = [a.selected[i] ? "sparsek-projection-sel" : "", a.window[i] ? "sparsek-projection-win" : ""].join(" ").trim();
    out.push(`<rect class="sparsek-projection-cell ${cls}" x="${x - g.col / 2 + 1.5}" y="${g.stripY}" width="${g.col - 3}" height="20" rx="2"/>`);
  }
  return `<svg class="sparsek-projection-svg sparsek-projection-w${W}" viewBox="0 0 ${W} ${g.H}" role="group" aria-label="Scores, threshold and mask of the SparseK projection">${out.join("")}</svg>`;
}

export const plots = (s: State, p: Projection = project(s.z, s.k)): string => WIDTHS.map((w) => svg(s, w, p)).join("");

export function readout(s: State, p: Projection = project(s.z, s.k)): string {
  const a = attended(p, s.w, N);
  const S = p.fractional.length;
  const zeros = N - S - p.ones.length;
  const sum = p.m.reduce((x, y) => x + y, 0);
  const lines: string[] = [];
  lines.push(
    `τ = <strong>${f2(p.tau)}</strong>. The mask sums to ${f2(sum)}: ${p.ones.length} ${p.ones.length === 1 ? "key" : "keys"} at 1, <span class="sparsek-projection-tfrac">${S} fractional</span>, ${zeros} at 0.` +
      (s.k === 1 ? " With k = 1 the projection is sparsemax." : ""),
  );
  if (S > 0) {
    const fi = s.focus !== null && p.fractional.includes(s.focus) ? s.focus : p.fractional[0];
    lines.push(
      `Gradient reaches only the ${S} fractional ${S === 1 ? "key" : "keys"}: raising key ${fi + 1}'s score by δ raises its mask by ${f2(1 - 1 / S)}δ${S > 1 ? ` and lowers each other fractional key's by ${f2(1 / S)}δ` : ""}, since τ moves by δ/${S}.`,
    );
  } else {
    lines.push(`No key is fractional, so no score receives gradient; τ sits in a flat stretch where moving one score does not change the mask.`);
  }
  lines.push(`The query attends to ${a.count} of ${N} keys: ${a.selected.filter(Boolean).length} with a nonzero mask and a window of the last ${s.w}.`);
  return lines.map((l) => `<p>${l}</p>`).join("");
}

export const CAPTION = `Computed in your browser. The starting scores are the natural logs of the attention weights of query ${ROW + 1} in layer ${LAYER + 1}, head ${HEAD + 1} of the character-level decoder in Decoder-only transformers; the keys are the characters of its prompt. Drag a bar, or focus it and use the arrow keys, to change one score. The shaded band runs from τ to τ + 1: keys above it get mask 1, keys below it 0, and keys inside it a fraction (orange). The bottom row marks the keys with a nonzero mask (blue) and the sliding window (outlined).`;

export function render(props: { k?: number | string; w?: number | string } = {}): string {
  const s = initialState(props);
  const p = project(s.z, s.k);
  const stepper = (name: string, label: string, value: number) =>
    `<span class="sparsek-projection-step" role="group" aria-label="${label}"><span>${label}</span><button type="button" name="${name}-down" aria-label="Decrease ${label}" disabled>−</button><output name="${name}">${value}</output><button type="button" name="${name}-up" aria-label="Increase ${label}" disabled>+</button></span>`;
  return [
    `<figure class="sparsek-projection" data-k="${s.k}" data-w="${s.w}">`,
    `<div class="sparsek-projection-chart">`,
    `<div class="sparsek-projection-head">${stepper("k", "k", s.k)}${stepper("w", "window w", s.w)}<button type="button" name="reset" class="sparsek-projection-reset" disabled>Recorded scores</button></div>`,
    `<div class="sparsek-projection-plot" data-part="plot">${plots(s, p)}</div>`,
    `</div>`,
    `<div class="sparsek-projection-readout" data-part="readout" aria-live="polite">${readout(s, p)}</div>`,
    `<figcaption>${CAPTION}</figcaption>`,
    `</figure>`,
  ].join("");
}
