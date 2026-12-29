// Markup for the race: a row per piece of the prompt, first piece on top, time to the right.

import { COMPUTE_ALONE, PIECES, RATIOS, bars, both, loadAlone } from "./model.ts";

export const START = 1;
const SPAN = COMPUTE_ALONE * 1.08;
const pct = (t: number): string => `${((100 * t) / SPAN).toFixed(2)}%`;
const s = (t: number): string => `${t.toFixed(1)} s`;
const NAMES: Record<number, string> = { 0.25: "¼", 0.5: "½" };

export function drawing(ratio: number): string {
  const row = 100 / PIECES;
  return `${bars(ratio)
    .map((b) => `<i data-who="${b.who}" style="left:${pct(b.from)};width:${pct(b.to - b.from)};top:${(row * b.piece).toFixed(3)}%;height:${row.toFixed(3)}%"></i>`)
    .join("")}<span class="race-end" style="left:${pct(both(ratio))}"></span>`;
}

export const times = (ratio: number): string =>
  `<span>Load alone <b>${s(loadAlone(ratio))}</b></span> <span>Compute alone <b>${s(COMPUTE_ALONE)}</b></span> <span>Both <b>${s(both(ratio))}</b></span>`;

export function render(): string {
  const speeds = RATIOS.map((r) => `<label><input type="radio" name="speed" value="${r}"${r === START ? " checked" : ""} disabled><span>${NAMES[r] ?? r}×</span></label>`).join("");
  const seconds = Array.from({ length: Math.floor(SPAN) + 1 }, (_, i) => i);
  return `<fieldset><legend>Loading speed, as a multiple of computing speed</legend>${speeds}</fieldset>
<p class="race-times" data-part="times" aria-live="polite">${times(START)}</p>
<div class="race-frame"><span class="race-side">start of the prompt</span>
<div class="race-plot" role="img" aria-label="When each sixteenth of the prompt was ready: computed from the start of the prompt, loaded from its end"><div data-part="drawing">${drawing(START)}</div><span class="race-alone" style="left:${pct(COMPUTE_ALONE)}"></span></div>
<span class="race-side">end of the prompt</span>
<p class="race-axis" aria-hidden="true">${seconds.map((t) => `<span style="left:${pct(t)}">${t}${t === seconds.length - 1 ? " s" : ""}</span>`).join("")}</p></div>
<p class="race-key"><span><i data-who="computed"></i> computed</span> <span><i data-who="loaded"></i> loaded</span> <span><i class="race-dash"></i> compute alone, done</span></p>`;
}
