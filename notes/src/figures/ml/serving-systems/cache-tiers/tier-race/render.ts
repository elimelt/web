// Markup for the race: the prompt from top to bottom, time to the right.

import { CHUNKS, PIECES, RATIOS, WHOLE, bars, both, loadAlone } from "./model.ts";

export const START = 1;
const SPAN = WHOLE * 1.12;
const pct = (t: number): string => `${((100 * t) / SPAN).toFixed(2)}%`;
const s = (t: number): string => `${t.toFixed(1)} s`;
const NAMES: Record<number, string> = { 0.25: "¼", 0.5: "½" };

export function drawing(ratio: number): string {
  const row = 100 / PIECES;
  const end = both(ratio);
  return `${bars(ratio)
    .map((b) => `<i data-who="${b.who}" style="left:${pct(b.from)};width:${pct(b.to - b.from)};top:${(row * b.piece).toFixed(3)}%;height:${(row * b.count).toFixed(3)}%"></i>`)
    .join("")}<span class="race-end${end > 0.6 * SPAN ? " race-late" : ""}" style="left:${pct(end)}"><b>both ${s(end)}</b></span>`;
}

export const times = (ratio: number): string => `Computing alone in chunks: ${s(CHUNKS)}. Loading alone: ${s(loadAlone(ratio))}.`;

export function render(): string {
  const speeds = RATIOS.map((r) => `<label><input type="radio" name="speed" value="${r}"${r === START ? " checked" : ""} disabled><span>${NAMES[r] ?? r}×</span></label>`).join("");
  const seconds = Array.from({ length: Math.floor(SPAN) + 1 }, (_, i) => i);
  return `<fieldset><legend>Loading speed against computing</legend>${speeds}</fieldset>
<p class="race-times" data-part="times" aria-live="polite">${times(START)}</p>
<div class="race-frame"><span class="race-side">first token</span>
<div class="race-plot" role="img" aria-label="When each part of the prompt was ready: computed from the first token on, loaded from the last token back"><div data-part="drawing">${drawing(START)}</div><span class="race-alone" style="left:${pct(WHOLE)}"><b>computed whole ${s(WHOLE)}</b></span></div>
<span class="race-side">last token</span>
<p class="race-axis" aria-hidden="true">${seconds.map((t) => `<span style="left:${pct(t)}">${t}${t === seconds.length - 1 ? " s" : ""}</span>`).join("")}</p></div>
<p class="race-key"><span><i data-who="computed"></i> computed, up to 512 tokens at a time</span> <span><i data-who="loaded"></i> loaded, 128 at a time</span></p>`;
}
