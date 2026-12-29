// Markup for the square: 25 machines, A's list in one colour and that of the
// machine it shares least with in another, split where they overlap.

import { A, LEAST, N, SHAPES, SIDE, col, judge, listOf, row, type Verdict } from "./model.ts";

export function gridHtml(shape: number[], v: Verdict, live: boolean): string {
  const a = new Set(shape);
  const b = new Set(listOf(shape, v.b));
  return Array.from({ length: N }, (_, m) => {
    const home = m === A ? "A" : m === v.b ? "B" : "";
    const by = [a.has(m) ? "A" : "", b.has(m) ? "B" : ""].filter(Boolean);
    const cls = ["vo-cell", ...by.map((x) => `by-${x.toLowerCase()}`), home ? `home-${home.toLowerCase()}` : ""].join(" ").trim();
    const name = `${home ? `Machine ${home}, r` : "R"}ow ${row(m) + 1}, column ${col(m) + 1}${by.length ? `, asked by ${by.join(" and ")}` : ""}`;
    const tags = home ? `<b>${home}</b>` : by.map((x) => `<i class="tag-${x.toLowerCase()}">${x}</i>`).join("");
    return `<button type="button" class="${cls}" value="${m}" aria-label="${name}"${m === A ? ' aria-disabled="true"' : ` aria-pressed="${a.has(m)}"`}${live ? "" : " disabled"}>${tags}</button>`;
  }).join("");
}

export function wordsHtml(shape: number[], v: Verdict, best: number): string {
  const k = shape.length;
  const size = `<p class="vo-size"><b>${k}</b> on each list</p>`;
  if (v.apart.length) {
    return `${size}<p class="vo-bad">A and B ask nobody in common, so nothing stops both from writing.</p>
<p>${v.apart.length === 1 ? "B is the only machine" : `${v.apart.length} of the other 24 machines are`} out of A's reach like that.</p>`;
  }
  const least = k === LEAST ? "No shorter list does it." : best < k ? `Your shortest that works has ${best}.` : "";
  return `${size}<p class="vo-good">Any two machines ask at least one in common.</p>
<p>A and B share ${v.common === 1 ? "one, the only one that can keep them apart" : `${v.common}`}. ${least}</p>`;
}

export function render(): string {
  const v = judge(SHAPES.row);
  return `<div class="vo-grid" data-part="grid" style="--side:${SIDE}">${gridHtml(SHAPES.row, v, false)}</div>
<div class="vo-words" data-part="words" aria-live="polite">${wordsHtml(SHAPES.row, v, Infinity)}</div>`;
}
