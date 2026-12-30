// Markup for the cold and cached timing: a bar as long as each run took,
// filled in again when the reader times it on their own device.

import { CACHED, TOKENS } from "./model.ts";
import recorded from "./recorded.json" with { type: "json" };

/** Medians of runs in Node, by time_page_model.ts in the note's experiments. */
export const RECORDED = { cold: recorded.cold, cached: recorded.cached };

export const ms = (v: number): string => `${v < 10 ? v.toFixed(1) : v.toFixed(0)} ms`;
export const width = (v: number, longest: number): string => `${((v / longest) * 100).toFixed(1)}%`;

const row = (what: string, part: "cold" | "cached"): string =>
  `<div class="cw-row"><span class="cw-name">${what}</span><span class="cw-track"><i data-part="${part}-bar" style="width:${width(RECORDED[part], RECORDED.cold)}"></i><output name="${part}">${ms(RECORDED[part])}</output></span></div>`;

export function render(): string {
  return `${row(`nothing stored<b>${TOKENS} tokens to run</b>`, "cold")}
${row(`${CACHED} stored<b>${TOKENS - CACHED} to run</b>`, "cached")}
<p class="cw-foot"><button type="button" name="run" disabled>Time it on this device</button> <span data-part="note" aria-live="polite">Measured on a cloud machine with no GPU.</span></p>`;
}
