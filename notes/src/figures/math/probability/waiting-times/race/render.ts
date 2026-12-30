// Markup for the race: the clocks and their rates, 160 races sorted by length
// and colored by the first clock to ring, and below them each clock's share of every fifth.

import { NAMES, RACES, RATES, START, exact, races, type Setup } from "./model.ts";

/** Top of the drawing. A race that lasted longer is drawn as tall as this. */
export const MINUTES = 0.75;

const percent = (v: number): string => (v > 0 && v < 0.01 ? "&lt;1%" : `${Math.round(v * 100)}%`);
const seconds = (minutes: number): string => `${Math.round(minutes * 60)} s`;

export interface View {
  /** One path per clock: the races it won. */
  bars: string[];
  wins: string[];
  lengths: string[];
  fifths: string;
}

export function view(setup: Setup): View {
  const bars = ["", "", ""];
  races(setup).forEach((r, i) => {
    const top = 100 - Math.max(0.8, Math.min(100, (r.time / MINUTES) * 100));
    bars[r.winner] += `M${i + 0.1} 100V${top.toFixed(2)}H${i + 0.9}V100Z`;
  });
  const e = exact(setup);
  const fifths = e.fifths
    .map((f) => `<div>${[2, 1, 0].map((i) => `<span class="rc-${NAMES[i]}" style="height:${(f[i] * 100).toFixed(2)}%">${f[i] >= 0.1 ? `${NAMES[i]} ${percent(f[i])}` : ""}</span>`).join("")}</div>`)
    .join("");
  return { bars, wins: e.wins.map(percent), lengths: e.length.map(seconds), fifths };
}

export function render(): string {
  const v = view(START);
  const clocks = NAMES.map(
    (n, i) => `<div class="rc-clock rc-${n}"><label><b>${n}</b> <span class="rc-word">at rate</span> <output data-part="rate${n}">${START.rates[i]}</output> a&nbsp;minute <input type="range" name="${n}" min="${RATES.min}" max="${RATES.max}" step="1" value="${START.rates[i]}" aria-label="Rate of ${n}, per minute" disabled></label>
<p>first in <output data-part="wins${n}">${v.wins[i]}</output></p><p>mean length when first <output data-part="length${n}">${v.lengths[i]}</output></p></div>`,
  ).join("");
  return `<div class="rc-clocks">${clocks}</div>
<label class="rc-ages"><input type="checkbox" name="ages" disabled> C ages: same mean wait, but a rising hazard rate</label>
<p class="rc-note">${RACES} races from shortest to longest, each a bar in the color of the clock that rang first</p>
<div class="rc-plot" role="img" aria-label="${RACES} races sorted from the shortest to the longest, each a bar as tall as the race was long, in the color of the clock that rang first"><svg viewBox="0 0 ${RACES} 100" preserveAspectRatio="none" aria-hidden="true">${NAMES.map((n, i) => `<path class="rc-${n}" fill="currentColor" data-part="bars${n}" d="${v.bars[i]}"/>`).join("")}</svg>
<span class="rc-scale">45 seconds or more</span></div>
<p class="rc-note">How often each clock is first, for each fifth of the races by length (exact)</p>
<div class="rc-fifths" data-part="fifths" role="img" aria-label="How often each clock is first, for each fifth of all races by length">${v.fifths}</div>
<div class="rc-ends" aria-hidden="true"><span>shortest fifth</span><span>longest fifth</span></div>
<p class="rc-say" aria-live="polite" data-part="say">${say(START)}</p>`;
}

/** The lower bars in words, for a reader who can't see them. */
export function say(setup: Setup): string {
  const { fifths } = exact(setup);
  const of = (f: number[]) => NAMES.map((n, i) => `${n} ${percent(f[i])}`).join(", ");
  return `Shortest fifth of races: ${of(fifths[0])}. Longest fifth: ${of(fifths[4])}.`;
}
