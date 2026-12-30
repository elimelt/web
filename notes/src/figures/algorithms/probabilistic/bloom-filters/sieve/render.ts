// Markup of the sieve: a line that falls with every probe, and a dot where
// the line of each other number of probes would end.

import { box, curve, dot, svg, x, y, type Scale } from "../plot.ts";
import { BITS, MOST, left, ones } from "./model.ts";

const S: Scale = { probes: MOST, top: 1e6, floor: 4000, ticks: [1e6, 1e5, 1e4] };
export const START = 7;

const TALL = 6.3; // height of the count, in % of the box
const NEAR = 5; // dots on each side that the count may cover on a phone

/** Where the count goes: past the grey dots beside it, and off the horizontal rules. */
export function countTop(probes: number, bits: number): number {
  const below = probes > 9;
  const beside = Array.from({ length: NEAR + 1 }, (_, i) => (below ? probes - i : probes + i)).filter((k) => k <= MOST);
  const ys = beside.map((k) => y(S, left(bits, k)[k]));
  let top = below ? Math.max(...ys) + 4 : Math.min(...ys) - 3 - TALL;
  for (const t of S.ticks) {
    const rule = y(S, t);
    if (rule > top - 1 && rule < top + TALL + 1) top = below ? rule + 1 : rule - 1 - TALL;
  }
  return top;
}

const n = (v: number): string => Math.round(v).toLocaleString("en-US");

export function curves(probes: number, twice: boolean): string {
  const bits = twice ? BITS / 2 : BITS;
  const line = left(bits, probes);
  const end = line[probes];
  const others = Array.from({ length: MOST }, (_, i) => i + 1)
    .filter((k) => k !== probes)
    .map((k) => dot(S, k, left(bits, k)[k], "bs-other"))
    .join("");
  const side = probes > 9 ? "bs-before" : "bs-after";
  return `${svg(curve(S, line, "bs-line"))}${others}${line.map((v, i) => (i ? dot(S, i, v, i === probes ? "bs-end" : "") : "")).join("")}<b class="bs-count ${side}" style="left:${x(S, probes).toFixed(2)}%;top:${countTop(probes, bits).toFixed(2)}%">${n(end)} left</b>`;
}

export const share = (probes: number, twice: boolean): number => Math.round(100 * ones(twice ? BITS / 2 : BITS, probes));

export const load = (twice: boolean): string => (twice ? "10 bits for each planned key, so only 5 for each added one" : "10 bits for each key");

export function render(): string {
  return `<div class="bs-top"><label class="bs-probes"><span>Probes per key <output name="probes">${START}</output></span><input type="range" name="count" min="1" max="${MOST}" step="1" value="${START}" disabled></label>
<p class="bs-ones"><span>Ones in the array <output name="ones">${share(START, false)}%</output></span><span class="bs-meter" aria-hidden="true"><span data-part="meter" style="width:${share(START, false)}%"></span></span></p>
<label class="bs-twice"><input type="checkbox" name="twice" disabled> twice as many keys as planned</label></div>
<p class="bp-axis">Absent keys left, of a million</p>
${box(S, [0, 2, 4, 6, 8, 10, 12, 14, 16], "Absent keys left after each probe, on a log scale", curves(START, false))}
<p class="bp-axis bp-below">Probes made</p>
<p class="bp-axis">The line shows the keys left after each probe. The faint dots show where other numbers of probes end. The memory is <span data-part="load">${load(false)}</span>.</p>`;
}
