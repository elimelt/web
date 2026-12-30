// Markup for the triangle of work: rows are tokens, each as long as the text
// it attends to, in the colour of the GPU that holds it.

import { FAIR, GPUS, S, SLICE, dealt, outcome, ownersOf, type Deal, type Outcome } from "./model.ts";

/** Bars are drawn against a fair share, on one scale in both figures: no deal reaches twice a share. */
export const WIDEST = 2;
const pct = (x: number): string => `${+(x * 100).toFixed(2)}%`;

export const START = 40;
export const DEALS: [Deal, string][] = [
  ["quarters", "contiguous quarters"],
  ["ends", "zigzag"],
  ["docs", "zigzag within each document"],
  ["cards", "token by token"],
];

export function triangle(o: Outcome, boundary = S): string {
  const shapes = o.runs
    .map(({ gpu, from, to, doc }) => `<polygon class="cp-${GPUS[gpu]}${to - from > 1 ? " cp-cut" : ""}" points="${doc},${from} ${from},${from} ${to},${to} ${doc},${to}"/>`)
    .join("");
  const cut = boundary > 0 && boundary < S ? `<path class="cp-boundary" d="M0 ${boundary}H${S}M${boundary} 0V${S}"/>` : "";
  return `<svg viewBox="0 0 ${S} ${S}" aria-hidden="true"><rect class="cp-back" width="${S}" height="${S}"/>${shapes}${cut}</svg>`;
}

/** Thin labels overlap by half a pixel, or rounding leaves gaps between them. */
export function rowLabels(o: Outcome): string {
  return o.runs
    .map((r) => {
      const tokens = r.to - r.from;
      return `<span class="cp-tag cp-${GPUS[r.gpu]}${tokens > 2 ? "" : " cp-thin"}" style="top:${pct(r.from / S)};height:${tokens > 2 ? pct(tokens / S) : `calc(${pct(tokens / S)} + 0.5px)`}">${tokens > 2 ? GPUS[r.gpu] : ""}</span>`;
    })
    .join("");
}

export const sliceLabel = (slices: string, i: number, held: number | null): string =>
  `Tokens ${i * SLICE + 1} to ${(i + 1) * SLICE}, on GPU ${slices[i]}. ${held === null ? "Select this slice and another to exchange their GPUs." : held === i ? "Selected." : `Exchange with tokens ${held * SLICE + 1} to ${(held + 1) * SLICE}.`}`;

export function sliceButtons(slices: string): string {
  return [...slices]
    .map((g, i) => `<button type="button" disabled class="cp-tag cp-${g}" data-slice="${i}" aria-pressed="false" aria-label="${sliceLabel(slices, i, null)}" style="top:${pct(i / 8)};height:${pct(1 / 8)}">${g}</button>`)
    .join("");
}

export function bars(o: Outcome): string {
  const rows = GPUS.map((g, i) => {
    const mine = o.runs.filter((r) => r.gpu === i);
    const pieces = (mine.length > 4 ? [{ pairs: o.work[i] }] : mine).map((r) => `<i class="cp-${g}" style="width:${pct(r.pairs / o.share / WIDEST)}"></i>`).join("");
    const top = i === o.busiest && o.slowdown > 1.005;
    return `<div class="cp-row"><span class="cp-gpu">${g}</span><span class="cp-bar">${pieces}</span><span class="cp-times${top ? " cp-top" : ""}">${(o.work[i] / o.share).toFixed(2)}</span></div>`;
  }).join("");
  return `<div class="cp-rows">${rows}<span class="cp-share" style="--at:${1 / WIDEST}"></span></div>`;
}

export function verdict(o: Outcome): string {
  if (o.slowdown < 1.005) return `<b>1.00</b> Equal work on all GPUs.`;
  return `<b>${o.slowdown.toFixed(2)}</b> times as long as an equal split. GPU ${GPUS[o.busiest]} has the most work.`;
}

export const docsLabel = (b: number): string => (b === 0 || b === S ? `one document of ${S} tokens` : `documents of ${b} and ${S - b} tokens`);

export function render(docs: boolean): string {
  const boundary = docs ? START : S;
  const o = outcome(docs ? dealt("ends", boundary) : ownersOf(FAIR), boundary);
  const labels = docs ? rowLabels(o) : sliceButtons(FAIR);
  const slider = docs
    ? `<label class="cp-slide"><span data-part="where">${docsLabel(boundary)}</span><input type="range" name="boundary" min="0" max="${S}" step="${SLICE}" value="${boundary}" disabled aria-label="Where the second document begins" aria-valuetext="${docsLabel(boundary)}"></label>`
    : "";
  const choice = docs
    ? `<fieldset class="cp-deals"><legend>Assignment</legend>${DEALS.map(([k, words]) => `<label><input type="radio" name="deal" value="${k}"${k === "ends" ? " checked" : ""} disabled> ${words}</label>`).join("")}</fieldset>`
    : "";
  return `<div class="cp-left"><p class="cp-axis">each token (down) and the tokens it attends to (across)</p>
<div class="cp-tri"><div class="cp-labels" data-part="labels">${labels}</div><div class="cp-draw" data-part="draw">${triangle(o, boundary)}</div>${slider}</div></div>
<div class="cp-right">${choice}<p class="cp-axis">work of each GPU, 1 = an equal share</p><div data-part="bars">${bars(o)}</div>
<p class="cp-verdict" data-part="verdict" aria-live="polite">${verdict(o)}</p></div>`;
}

