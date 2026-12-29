// Markup for the square of pairs: item i is row i and column i, and the cell
// above the diagonal where row i meets column j is the pair (i, j).

import { count } from "#lib/format.ts";
import { N, blocks, items, pairs } from "./model.ts";

/** The first cut is strongest. */
export const shade = (depth: number): string => Math.max(0.2, 0.92 * 0.76 ** depth).toFixed(2);

export function squareSvg(cut: number): string {
  const rects = blocks(cut)
    .map((b) => `<rect x="${b.lo + b.left}" y="${b.lo}" width="${b.size - b.left}" height="${b.left}" opacity="${shade(b.depth)}"/>`)
    .join("");
  return `${rects}<path class="ps-diagonal" d="M0 0L${N} ${N}"/><path class="ps-cut" d="M${cut} 0V${cut}H${N}"/>`;
}

const TOP = 2079;
const bar = (name: string, cls: string, n: number): string =>
  `<p class="ps-bar"><span>${name} <b>${count(n)}</b></span><i class="${cls}" style="width:${((n / TOP) * 100).toFixed(1)}%"></i></p>`;

export function talliesHtml(cut: number): string {
  const b = blocks(cut);
  return bar("Pairs separated", "ps-pairs", pairs(b)) + bar("Items the merges look at", "ps-items", items(b));
}

export const cutText = (cut: number): string => `${cut} of every ${N} items to the left`;

export function render(cut = N / 2): string {
  return `<div class="ps-plot"><p class="ps-name" aria-hidden="true">Where every call cuts</p><input type="range" name="cut" min="1" max="${N - 1}" value="${cut}" aria-label="Where every call cuts" aria-valuetext="${cutText(cut)}" disabled>
<svg viewBox="0 0 ${N} ${N}" role="img" aria-label="All pairs of ${N} items, in one rectangle for each cut"><g data-part="square">${squareSvg(cut)}</g></svg></div>
<div class="ps-side"><div data-part="tallies">${talliesHtml(cut)}</div>
<p class="ps-key">Every pair of ${N} items, one cell each. A rectangle holds the pairs that one cut separates, the first cut’s in the strongest color.</p></div>`;
}
