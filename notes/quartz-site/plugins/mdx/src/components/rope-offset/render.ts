// Markup for the RoPE offset figure. The build renders it with the query at
// position 12 and the key at 4; the client redraws the ruler, the dials and
// the readout as the reader drags the two markers. The ruler is drawn for
// the page column and for a phone, and CSS shows one of them.

import { esc, num } from "../../shared/format";
import { D, dials, HALF, POSITIONS, vectors, wavelength, type Vectors } from "./model";

export interface State {
  m: number;
  n: number;
  locked: boolean;
  same: boolean;
  seed: number;
}

export const initialState = (): State => ({ m: 12, n: 4, locked: false, same: true, seed: 7 });

export interface Geo {
  W: number;
  H: number;
  left: number;
  right: number;
  line: number;
}

export const GEOS: Record<"wide" | "narrow", Geo> = {
  wide: { W: 640, H: 66, left: 14, right: 14, line: 33 },
  narrow: { W: 380, H: 72, left: 12, right: 12, line: 36 },
};

export const xOf = (g: Geo, p: number) => g.left + (p / (POSITIONS - 1)) * (g.W - g.left - g.right);
export const posOf = (g: Geo, x: number) => Math.max(0, Math.min(POSITIONS - 1, Math.round(((x - g.left) / (g.W - g.left - g.right)) * (POSITIONS - 1))));

function marker(g: Geo, which: "q" | "k", p: number, disabled: boolean): string {
  const x = xOf(g, p);
  const up = which === "q";
  const y0 = g.line;
  const tri = up ? `M${x} ${y0 - 3}L${x - 7} ${y0 - 15}L${x + 7} ${y0 - 15}Z` : `M${x} ${y0 + 3}L${x - 7} ${y0 + 15}L${x + 7} ${y0 + 15}Z`;
  const ly = up ? y0 - 20 : y0 + 29;
  const name = up ? "query" : "key";
  const anchor = x < 40 ? "start" : x > g.W - 40 ? "end" : "middle";
  return [
    `<g class="rope-marker rope-${which}" data-marker="${which}" role="slider" tabindex="${disabled ? -1 : 0}" aria-label="${name} position" aria-valuemin="0" aria-valuemax="${POSITIONS - 1}" aria-valuenow="${p}">`,
    `<rect class="rope-hit" x="${x - 14}" y="${up ? y0 - 32 : y0}" width="28" height="32"/>`,
    `<path class="rope-tri" d="${tri}"/>`,
    `<text class="rope-mlabel" x="${x}" y="${ly}" text-anchor="${anchor}">${up ? "q" : "k"} ${p}</text>`,
    `</g>`,
  ].join("");
}

export function ruler(s: State, g: Geo, disabled: boolean): string {
  const parts: string[] = [`<rect class="rope-track" x="${g.left}" y="${g.line - 32}" width="${g.W - g.left - g.right}" height="64"/>`];
  parts.push(`<line class="rope-axis" x1="${g.left}" x2="${g.W - g.right}" y1="${g.line}" y2="${g.line}"/>`);
  for (let p = 0; p < POSITIONS; p += 16) {
    const x = xOf(g, p);
    parts.push(`<line class="rope-tickline" x1="${x}" x2="${x}" y1="${g.line - (p % 64 ? 2 : 4)}" y2="${g.line + (p % 64 ? 2 : 4)}"/>`);
  }
  parts.push(
    `<text class="rope-end" x="${g.left}" y="${g.line + 16}" text-anchor="start">0</text>`,
    `<text class="rope-end" x="${g.W - g.right}" y="${g.line + 16}" text-anchor="end">${POSITIONS - 1}</text>`,
  );
  // The span between the two markers.
  const a = xOf(g, Math.min(s.m, s.n));
  const b = xOf(g, Math.max(s.m, s.n));
  parts.push(`<rect class="rope-span" x="${a}" y="${g.line - 2}" width="${b - a}" height="4"/>`);
  parts.push(marker(g, "k", s.n, disabled), marker(g, "q", s.m, disabled));
  return `<svg class="rope-ruler" viewBox="0 0 ${g.W} ${g.H}" data-geo="${g.W}" role="group" aria-label="Token positions 0 to ${POSITIONS - 1}; drag or use the arrow keys on the query and key markers">${parts.join("")}</svg>`;
}

function dialSvg(d: ReturnType<typeof dials>[number], scale: number, maxTerm: number): string {
  const c = 30;
  const R = 25;
  const hand = (v: [number, number]) => [c + (R * v[0]) / scale, c - (R * v[1]) / scale];
  const [qx, qy] = hand(d.q);
  const [kx, ky] = hand(d.k);
  const tone = d.term >= 0 ? "pos" : "neg";
  const op = Math.min(1, Math.abs(d.term) / maxTerm);
  return [
    `<svg class="rope-dial" viewBox="0 0 60 60" aria-hidden="true">`,
    `<circle class="rope-face rope-${tone}" cx="${c}" cy="${c}" r="${R + 3}" style="fill-opacity:${(0.08 + 0.5 * op).toFixed(3)}"/>`,
    `<circle class="rope-rim" cx="${c}" cy="${c}" r="${R + 3}"/>`,
    `<line class="rope-hk" x1="${c}" y1="${c}" x2="${kx.toFixed(2)}" y2="${ky.toFixed(2)}"/>`,
    `<line class="rope-hq" x1="${c}" y1="${c}" x2="${qx.toFixed(2)}" y2="${qy.toFixed(2)}"/>`,
    `<circle class="rope-hub" cx="${c}" cy="${c}" r="2"/>`,
    `</svg>`,
  ].join("");
}

const fmtWave = (w: number) => (w < 100 ? num(w, w < 10 ? 1 : 0) : w < 10000 ? `${Math.round(w)}` : `${num(w / 1000, 0)}k`);

export function dialGrid(s: State, v: Vectors = vectors(s.seed, s.same)): string {
  const ds = dials(v.q, v.k, s.m, s.n);
  let scale = 0;
  for (const d of ds) scale = Math.max(scale, Math.hypot(...d.q), Math.hypot(...d.k));
  const maxTerm = Math.max(...ds.map((d) => Math.abs(d.term)), 1e-9);
  return ds
    .map(
      (d) =>
        `<div class="rope-cell" title="${esc(`pair ${d.i}: dimensions ${d.i} and ${d.i + HALF}, one turn per ${num(wavelength(d.i), 1)} tokens; term ${num(d.term, 2)}`)}">${dialSvg(d, scale, maxTerm)}<span class="rope-wave">${fmtWave(wavelength(d.i))}</span><span class="rope-term">${num(d.term, 1)}</span></div>`,
    )
    .join("");
}

export function readout(s: State, v: Vectors = vectors(s.seed, s.same)): string {
  const ds = dials(v.q, v.k, s.m, s.n);
  const total = ds.reduce((a, d) => a + d.term, 0);
  const off = s.m - s.n;
  return `<p><span class="rope-eq">q at ${s.m}, k at ${s.n}, m − n = ${num(off, 0)}</span> <span class="rope-eq">score q<sub>m</sub>·k<sub>n</sub> = sum of the ${HALF} dials = <strong>${num(total, 3)}</strong></span></p>`;
}

export function body(s: State, disabled: boolean): string {
  const v = vectors(s.seed, s.same);
  const dis = disabled ? " disabled" : "";
  return [
    `<div class="rope-wide" data-part="ruler-wide">${ruler(s, GEOS.wide, disabled)}</div>`,
    `<div class="rope-narrow" data-part="ruler-narrow">${ruler(s, GEOS.narrow, disabled)}</div>`,
    `<div class="rope-controls"><button type="button" name="lock" aria-pressed="${s.locked}"${dis}>Move q and k together</button>`,
    `<label class="rope-check"><input type="checkbox" name="same"${s.same ? " checked" : ""}${dis}> key vector = query vector</label>`,
    `<button type="button" name="draw"${dis}>Other random vectors</button></div>`,
    `<div class="rope-readout" data-part="readout" aria-live="polite">${readout(s, v)}</div>`,
    `<div class="rope-gridhead"><span>Pairs, fastest first: tokens per turn, and the pair's term of the score</span></div>`,
    `<div class="rope-grid" data-part="dials">${dialGrid(s, v)}</div>`,
  ].join("");
}

export function render(): string {
  const s = initialState();
  return [
    `<figure class="rope" data-seed="${s.seed}">`,
    `<div data-part="body">${body(s, true)}</div>`,
    `<figcaption>Drag the q and k markers, or focus one and use the arrow keys. Each dial is one of the ${HALF} pairs of a ${D}-dimensional head (dimension i with i + ${HALF}, as in Hugging Face's Llama code, base 10,000): the blue hand is the query's two components after rotation to position m, the orange hand the key's after rotation to n, and the dial's tint is the pair's term of the score, green when positive and red when negative. The vectors are standard normal draws, not taken from a trained model; the rotation and the score are computed exactly.</figcaption>`,
    `</figure>`,
  ].join("");
}
