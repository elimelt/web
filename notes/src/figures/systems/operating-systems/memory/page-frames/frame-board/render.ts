// Markup for the frame board: one square per frame, and above them a bar for
// every free block, in the row of its size.

import { blocks, FIRST, giveBack, largest, longestRun, start, TOP, type Step } from "./model.ts";

export const size = (order: number): string => `${4 << order} KB`;
export const hex = (frame: number): string => (FIRST + frame).toString(16);
const HALF = 16;

const frameLabel = (i: number, free: boolean): string => `Frame ${hex(i)}, ${free ? "free" : "in use"}`;

/** One half of the board. On a wide screen the halves stand side by side and read as one. */
function half(free: boolean[], from: number, live: boolean, focus: number): string {
  const bars = blocks(free)
    .filter((b) => b.at < from + HALF && b.at + (1 << b.order) > from)
    .map((b) => {
      const at = Math.max(b.at, from) - from;
      const span = Math.min(1 << b.order, HALF);
      const cut = b.order > 4 ? (from ? " fb-right" : " fb-left") : "";
      return `<i class="fb-block${cut}" style="grid-column:${at + 1}/span ${span};grid-row:${TOP + 1 - b.order}"></i>`;
    })
    .join("");
  const frames = Array.from({ length: HALF }, (_, k) => {
    const i = from + k;
    return `<span class="fb-frame${free[i] ? "" : " fb-used"}" data-frame="${i}"${live ? ` role="button" aria-pressed="${!free[i]}" tabindex="${i === focus ? 0 : -1}"` : ' role="img"'} aria-label="${frameLabel(i, free[i])}"></span>`;
  }).join("");
  return `<div class="fb-half"><div class="fb-bars" aria-hidden="true">${bars}</div><div class="fb-frames">${frames}</div><div class="fb-ends" aria-hidden="true"><span>${hex(from)}</span><span${from ? "" : ' class="fb-narrow"'}>${hex(from + HALF - 1)}</span></div></div>`;
}

/** The names of the rows, again for the second half where that goes below the first. */
const sizes = (more: string): string => `<div class="fb-sizes${more}" aria-hidden="true">${Array.from({ length: TOP + 1 }, (_, k) => `<span>${size(TOP - k)}</span>`).join("")}</div>`;

export const boardHtml = (free: boolean[], live: boolean, focus = 0): string =>
  `${sizes("")}${half(free, 0, live, focus)}${sizes(" fb-narrow")}${half(free, HALF, live, focus)}`;

export function sumHtml(free: boolean[]): string {
  const n = free.filter(Boolean).length;
  const top = largest(free);
  const run = longestRun(free);
  const most = top < 0 ? "nothing to hand out" : `largest request it can serve <b>${size(top)}</b>`;
  return `<b>${n * 4} KB</b> free, ${run * 4} KB of it in a row, ${most}.`;
}

const WHY = {
  used: "is in use",
  pieces: "is only partly free",
  outside: "lies outside the picture and has a page in use",
};

/** The kernel's walk up the sizes after one frame came back. */
export function trailHtml(frame: number, steps: Step[], opening = false): string {
  const items = steps.map((s) => {
    const p = `partner <code>${hex(s.partner)}</code>`;
    return s.result === "merged" ? `<li>${p} is free: merge to ${size(s.order + 1)}</li>` : `<li class="fb-stop">${p} ${WHY[s.result]}: stop at ${size(s.order)}</li>`;
  });
  const page = `<code>${hex(frame)}</code>`;
  return `<p>${opening ? `Say page ${page} was the last to come back:` : `Page ${page} comes back.`}</p><ol>${items.join("")}</ol>`;
}

export const takenHtml = (frame: number, before: number): string => `<p>Page <code>${hex(frame)}</code> is in use again.${before ? ` The ${size(before)} block it lay in is split around it.` : ""}</p>`;

/** The picture opens with an example: if this page came back last, it got as far as 32 KB. */
const LAST = 12;

export function render(): string {
  const free = start();
  const before = free.map((f, i) => f && i !== LAST);
  return `<div class="fb-board" data-part="board">${boardHtml(free, false)}</div>
<p class="fb-sum" data-part="sum" aria-live="polite">${sumHtml(free)}</p>
<div class="fb-trail" data-part="trail">${trailHtml(LAST, giveBack(before, LAST), true)}</div>`;
}
