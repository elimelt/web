// One line of the filter as 16 rows of 32 bits, with the bits that one key reads.

import { LINE, PROBES, different, visited } from "./model.ts";

const ACROSS = 32;
const FIRST = 100;
export const START = 96;

export function cells(step: number): string {
  const hit = new Set(visited(FIRST, step));
  return Array.from({ length: LINE }, (_, i) => {
    const cls = i === FIRST ? "sl-first" : hit.has(i) ? "sl-hit" : "sl-bit";
    return `<rect class="${cls}" fill="${cls === "sl-bit" ? "#ddd" : "#c65d21"}" x="${(i % ACROSS) + 0.08}" y="${Math.floor(i / ACROSS) + 0.08}" width="0.84" height="0.84"/>`;
  }).join("");
}

export const says = (step: number): string => {
  const d = different(FIRST, step);
  return `<b>${d}</b> different bit${d === 1 ? "" : "s"}`;
};

export function render(): string {
  return `<div class="sl-side"><label><span>Step <output name="step">${START}</output></span><input type="range" name="pick" min="0" max="${LINE - 1}" step="1" value="${START}" disabled></label>
<p>${PROBES} probes read <span data-part="says" aria-live="polite">${says(START)}</span></p></div>
<svg viewBox="0 0 ${ACROSS} ${LINE / ACROSS}" data-part="cells" role="img" aria-label="The 512 bits of one line, with those that the probes read filled in">${cells(START)}</svg>
<p class="sl-foot">The 512 bits of one line. Coloured: read by this key, starting at the outlined one.</p>`;
}
