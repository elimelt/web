// Markup: the chance of buying on each day over the ratio for each length of
// the season, in the same ten columns.

import { BOUND, DAYS, PRICE, RULES, TOP, chances, ratios, worst } from "./model.ts";

/** The lower plot runs from 1 to CEILING. Taller columns are cut off, and their number still shows. */
export const CEILING = 2.2;
const LOW = 1;
/** Share of each plot's height that a full column fills, so that its number fits above. */
export const FILL = 0.84;
export const up = (v: number): string => `${(FILL * 100 * Math.max(0, Math.min(1, (v - LOW) / (CEILING - LOW)))).toFixed(2)}%`;
export const high = (w: number): string => `${(FILL * 100 * (w / TOP)).toFixed(2)}%`;

export const percent = (q: number): string => {
  const v = q * 100;
  return v === 0 ? "0" : v < 1 ? "<1" : `${Math.round(v)}`;
};
export const times = (r: number): string => (r < 9.995 ? r.toFixed(2) : r.toFixed(0));
export const season = (d: number): string => (d === PRICE ? `${d} days or more` : d === 1 ? "1 day" : `${d} days`);
export const spoken = (weights: readonly number[], i: number): string => `day ${i + 1}, ${percent(chances(weights)[i]).replace("<", "under ")}%`;

export function verdict(weights: readonly number[]): string {
  const { ratio, days } = worst(chances(weights));
  const which =
    days.length === PRICE
      ? "for a season of every length"
      : days.length > 3
        ? `for seasons of <b>${days.length} different lengths</b>`
        : `for a season of <b>${days.map(season).join(" or ")}</b>`;
  return `Worst case: <b class="so-ratio">${times(ratio)}</b> times the least possible cost, ${which}.`;
}

const NAMES: [string, string][] = [["best", "Lowest worst case"], ["equal", "Equal chances"], ["fixed", "Always day 10"]];

export function render(): string {
  const start = RULES.best;
  const p = chances(start);
  const r = ratios(p);
  const w = worst(p);
  const buy = start.map((v, i) => `<div class="so-column" data-part="day-${i}" role="slider" aria-orientation="vertical" aria-label="Chance of buying on day ${i + 1}" aria-valuemin="0" aria-valuemax="${TOP}" aria-valuenow="${Math.round(v)}" aria-valuetext="${spoken(start, i)}"><i data-part="bar-${i}" style="height:${high(v)}"></i><span data-part="chance-${i}" style="bottom:${high(v)}">${percent(p[i])}</span></div>`).join("");
  const pay = r.map((v, i) => `<div class="so-column${w.days.includes(i + 1) ? " so-worst" : ""}" data-part="season-${i}"><i data-part="pay-${i}" style="height:${up(v)}"></i><span data-part="times-${i}" style="bottom:${up(v)}">${times(v)}</span></div>`).join("");
  const days = DAYS.map((d) => `<span>${d}</span>`).join("");
  const seasons = DAYS.map((d) => `<span>${d}${d === PRICE ? "+" : ""}</span>`).join("");
  const buttons = NAMES.map(([key, name]) => `<button type="button" data-rule="${key}" disabled>${name}</button>`).join("");
  return `<p class="so-buttons">${buttons}</p>
<p class="so-title so-buy" id="so-buy">Chance of buying on each day, % <span class="so-hint">(drag the columns)</span></p>
<div class="so-strip" data-part="strip" role="group" aria-labelledby="so-buy">${buy}</div>
<div class="so-days" aria-hidden="true">${days}</div>
<p class="so-title so-pay">Expected cost &divide; least possible cost, by length of the season in days</p>
<div class="so-ratios" data-part="ratios" role="img" aria-label="${ratioLabel(r)}">${pay}<div class="so-bound" style="bottom:${up(BOUND)}"></div></div>
<div class="so-days" aria-hidden="true">${seasons}</div>
<p class="so-verdict" data-part="verdict" aria-live="polite">${verdict(start)}</p>
<p class="so-key"><i></i>${BOUND.toFixed(2)}, the lowest worst case of any rule. The columns start at 1 and are cut off at ${CEILING}.</p>`;
}

export function ratioLabel(r: readonly number[]): string {
  return `Ratio by length of the season: ${r.map((v, i) => `${season(i + 1)}, ${times(v)}`).join("; ")}`;
}
