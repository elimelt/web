// A book is a dot: across, when its list is opened (log scale, so the slider
// below runs along the same axis); down, its place in a full scan.

import { count } from "#lib/format.ts";
import data from "./lists.json" with { type: "json" };
import { K, STEPS, search } from "./model.ts";
import type { Reader } from "./model.ts";

export const readers = data.readers as Reader[];
export const START = 3;
const W = 360;
const L = 14;
const R = 14;
const TOP = 12;
const ROW = 0.62;
const DEPTH = 300;
const step = (W - L - R) / (STEPS.length - 1);
const f = (x: number): string => String(Math.round(x * 100) / 100);
const x = (list: number): number => L + Math.log2(list) * step;
const y = (place: number): number => TOP + place * ROW;
const H = y(DEPTH) + 6;

export function drawing(who: number, at: number): string {
  const r = readers[who];
  const got = new Set(search(r, at).returned);
  const cut = at === STEPS.length - 1 ? W - 2 : x(STEPS[at] + 0.5);
  let on = "";
  let off = "";
  let rest = "";
  r.opened.forEach((l, i) => {
    const c = `cx="${f(x(l))}" cy="${f(y(i + 0.5))}"`;
    if (got.has(i)) on += `<circle ${c} r="1.9"/>`;
    else if (i < K) off += `<circle ${c} r="1.7"/>`;
    else rest += `<circle ${c} r="0.8"/>`;
  });
  const line = f(y(K));
  return `<rect class="rl-open" x="0" y="0" width="${f(cut)}" height="${f(H)}"/>
<line class="rl-line" x1="0" x2="${W}" y1="${line}" y2="${line}"/>
<text class="rl-text" x="${W - 2}" y="${f(y(K) - 4)}" text-anchor="end">the best 100</text>
<text class="rl-text" x="${W - 2}" y="${f(H - 3)}" text-anchor="end">places 101 to 300</text>
<g class="rl-rest">${rest}</g><g class="rl-off">${off}</g><g class="rl-on">${on}</g>`;
}

export function words(who: number, at: number): string {
  const r = readers[who];
  const s = search(r, at);
  const fill = s.returned.length - s.found + s.deeper;
  return `For this reader it scores <b>${count(r.scored[at])}</b> books and finds <b class="rl-good">${s.found}</b> of the best 100${fill ? `. The other ${fill} places are filled from lower in the full scan's order` : ""}.`;
}

export const average = (at: number): string => {
  const a = data.average[at];
  return `Over 10,000 readers, ${Math.round(a.recall * 100)}% of the best 100 are found. The hidden book is among the 100 returned for ${Math.round(a.kept * 100)}% as many readers as with a full scan.`;
};

export function render(): string {
  return `<p class="rl-key"><span><i class="rl-kon"></i>returned</span> <span><i class="rl-koff"></i>missed</span> <span class="rl-who"><button type="button" name="another" disabled>Another reader</button></span></p>
<svg viewBox="0 0 ${W} ${f(H)}" data-part="drawing" role="img" aria-label="One reader's best 300 books by the order in which the index opens their lists">${drawing(0, START)}</svg>
<label class="rl-slider"><input type="range" name="step" min="0" max="${STEPS.length - 1}" step="1" value="${START}" aria-label="Lists opened" aria-valuetext="${STEPS[START]} of 100 lists" disabled></label>
<div class="rl-ticks" aria-hidden="true">${STEPS.map((s) => `<span>${s}</span>`).join("")}</div>
<p class="rl-axis">lists opened, nearest first</p>
<div aria-live="polite"><p class="rl-words" data-part="words">${words(0, START)}</p><p class="rl-average" data-part="average">${average(START)}</p></div>`;
}

