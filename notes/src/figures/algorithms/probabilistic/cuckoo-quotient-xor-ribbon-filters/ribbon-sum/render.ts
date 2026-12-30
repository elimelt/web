// Two rows that begin at the same cell, and their sum. The track is the run they share.

import { CELLS, EARLIER, NEW, add, type Row } from "./model.ts";

const END = EARLIER.start + EARLIER.uses.length;

function row(name: string, r: Row, dropped = false): string {
  const cells = Array.from({ length: CELLS }, (_, c) => {
    const kind = [r.uses[c - r.start] ? "fu-on" : "", c >= EARLIER.start && c < END ? "fu-run" : "", dropped && c === EARLIER.start ? "fu-gone" : ""].filter(Boolean).join(" ");
    return `<i${kind && ` class="${kind}"`}></i>`;
  }).join("");
  const want = r.bit ? "odd" : "even";
  const used = r.uses.flatMap((u, i) => (u ? [r.start + i + 1] : [])).join(", ");
  return `<div class="fu-row${dropped ? " fu-sum" : ""}" role="img" aria-label="${name}: cells ${used}, sum must be ${want}"><b>${name}</b>${cells}<span>${want}</span></div>`;
}

export const render = (): string => row("earlier key", EARLIER) + row("new key", NEW) + row("sum", add(EARLIER, NEW)!, true);
