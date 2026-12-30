// One line of the filter as 16 rows of 32 bits, with the bits that one key reads.

import { LINE, PROBES, different, visited } from "./model.ts";

const ACROSS = 32;
const FIRST = 100;
export const START = 96;

export function cells(step: number): string {
  // How early each bit is first read; later ones are drawn fainter.
  const hit = new Map<number, number>();
  visited(FIRST, step).forEach((bit, probe) => hit.has(bit) || hit.set(bit, probe));
  return Array.from({ length: LINE }, (_, i) => {
    const cls = i === FIRST ? "sl-first" : hit.has(i) ? "sl-hit" : "sl-bit";
    return `<rect class="${cls}" fill="${cls === "sl-bit" ? "#ddd" : "#c65d21"}"${cls === "sl-hit" ? ` fill-opacity="${(1 - (0.6 * hit.get(i)!) / (PROBES - 1)).toFixed(2)}"` : ""} x="${(i % ACROSS) + 0.08}" y="${Math.floor(i / ACROSS) + 0.08}" width="0.84" height="0.84"/>`;
  }).join("");
}

export const says = (step: number): string => {
  const d = different(FIRST, step);
  return `<b>${d}</b> different bit${d === 1 ? "" : "s"}`;
};

export function render(): string {
  return `<div class="sl-side"><div class="sl-pick"><label>Step <input type="number" name="step" min="0" max="${LINE - 1}" step="1" value="${START}" disabled></label><input type="range" name="pick" aria-label="Step" min="0" max="${LINE - 1}" step="1" value="${START}" disabled></div>
<p>${PROBES} probes read <span data-part="says" aria-live="polite">${says(START)}</span></p></div>
<svg viewBox="0 0 ${ACROSS} ${LINE / ACROSS}" data-part="cells" role="img" aria-label="The 512 bits of one line, with those that the probes read filled in">${cells(START)}</svg>
<p class="sl-foot">The 512 bits of one line. Coloured: read by this key, first the outlined one, then fainter with every probe.</p>`;
}
