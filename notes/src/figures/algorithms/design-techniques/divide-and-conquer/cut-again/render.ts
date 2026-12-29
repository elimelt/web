// Markup for the product square and the two curves. Row and column are the
// digits of the two numbers, highest first.

import { count } from "#lib/format.ts";
import { CUTS, DIGITS, MS, cell, piece, products } from "./model.ts";

/** Finer pieces than this are under two pixels: they are drawn as a paler grid of these. */
const FINEST = 7;
export const START = 2;
/** The first cut is strongest, as in the square of pairs. */
const shade = (depth: number): string => Math.max(0.4, 0.92 * 0.82 ** depth).toFixed(2);

export function squareSvg(k: number): string {
  const d = Math.min(k, FINEST);
  const n = 2 ** d;
  const size = 128 / n;
  const paths: string[] = Array.from({ length: d + 1 }, () => "");
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const { kept, parted } = cell(r, c, d);
      if (kept) paths[parted] += `M${c * size} ${r * size}h${size}v${size}h-${size}z`;
    }
  }
  const pale = Math.sqrt(products(k) / products(d)).toFixed(2);
  const lines = d < 5 ? "" : ' stroke-width="0"';
  return `<g opacity="${pale}"${lines}>${paths.map((p, i) => (p ? `<path class="${i === d ? "ca-within" : "ca-cross"}" opacity="${i === d ? 1 : shade(i)}" d="${p}"/>` : "")).join("")}</g>`;
}

const W = 340;
const H = 250;
const L = 40;
const R = 10;
const T = 12;
const B = 40;
const x = (k: number): number => L + (k / CUTS) * (W - L - R);
const y = (share: number): number => T + (1 - share) * (H - T - B);
const f = (v: number): string => v.toFixed(1);
const time = MS.map((ms) => ms / MS[0]);
const work = MS.map((_, k) => products(k) / products(0));

/** Times beyond `seen` cuts are in the drawing but wait for the reader to get there. */
export function plotSvg(k: number, seen: number): string {
  const grid = [0, 0.5, 1].map((s) => `<path class="ca-grid" d="M${L} ${f(y(s))}H${W - R}"/><text x="${L - 7}" y="${f(y(s) + 4)}" text-anchor="end">${s * 100}%</text>`).join("");
  const ticks = [0, 3, 5, 7, 9, 11].map((i) => `<text x="${f(x(i))}" y="${H - B + 18}" text-anchor="middle">${count(piece(i))}</text>`).join("");
  const late = (i: number) => (i > seen ? " ca-later" : "");
  const legs = time.map((s, i) => (i ? `<path class="ca-time${late(i)}" d="M${f(x(i - 1))} ${f(y(time[i - 1]))}L${f(x(i))} ${f(y(s))}"/>` : "")).join("");
  const dots = time.map((s, i) => `<circle class="ca-dot${late(i)}" cx="${f(x(i))}" cy="${f(y(s))}" r="${i === k ? 5.5 : 3}"/>`).join("");
  return `${grid}${ticks}<text x="${f((L + W - R) / 2)}" y="${H - 4}" text-anchor="middle">digits in a piece when the cutting stops</text>
<path class="ca-at" d="M${f(x(k))} ${T}V${H - B}"/>
<path class="ca-work" d="M${work.map((s, i) => `${f(x(i))} ${f(y(s))}`).join("L")}"/><circle class="ca-workdot" cx="${f(x(k))}" cy="${f(y(work[k]))}" r="4.5"/>${legs}${dots}
<text class="ca-name-work" x="${f(x(5.7))}" y="${f(y(0.07))}" text-anchor="end">digit products</text><text class="ca-name-time" x="${f(x(1) + 10)}" y="${f(y(0.8))}">time</text>`;
}

const digits = (k: number): string => (piece(k) === 1 ? "single digits" : `${count(piece(k))} digits`);
export const cutText = (k: number): string => (k ? `Cut down to ${digits(k)}` : "Not cut");
export const readoutHtml = (k: number): string => `<b>${cutText(k)}</b> <span>${k ? `${count(3 ** k)} pieces` : "one piece"}</span> <span>${count(products(k))} digit products</span> <span>${Math.round(MS[k])} ms</span>`;

export function render(): string {
  return `<div class="ca-row"><div class="ca-square"><svg viewBox="0 0 128 128" role="img" aria-label="Every digit of one number times every digit of the other. Each cut removes a quarter of every piece."><g data-part="square">${squareSvg(START)}</g></svg></div>
<div class="ca-plot"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Digit products and measured time against the size at which cutting stops, as shares of the uncut product"><g data-part="plot">${plotSvg(START, START)}</g></svg>
<input type="range" name="cuts" min="0" max="${CUTS}" value="${START}" aria-label="Number of cuts" aria-valuetext="${cutText(START)}" disabled></div></div>
<p class="ca-read" data-part="readout" aria-live="polite">${readoutHtml(START)}</p>
<p class="ca-key">Left: what is still multiplied, with the digits of one number across and of the other down. A purple block is a product of two sums. The next cut takes a white quarter out of it, as out of any other piece. Right: shares of the uncut product, with times recorded in December 2026 (method below).</p>`;
}
