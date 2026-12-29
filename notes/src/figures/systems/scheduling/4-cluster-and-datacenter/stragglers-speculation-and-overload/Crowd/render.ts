// The same stage and the same scale, on a day when every machine is slower.
// The line is a fixed minute, or a multiple of what the tasks take today.

import { TASKS, extra, median, outcome } from "../Stage/model.ts";
import { signed } from "../Stage/render.ts";

export const FIXED = 15;
export const TIMES = 1.5;
export const START = 1;

export const lineAt = (slowdown: number, follow: boolean): number => (follow ? TIMES * median(TASKS.map((t) => t[1])) * slowdown : FIXED);

interface Look { w: number; h: number; x0: number; step: number; perMin: number }
const WIDE: Look = { w: 640, h: 236, x0: 30, step: 10, perMin: 2.7 };
const NARROW: Look = { w: 344, h: 236, x0: 24, step: 5.3, perMin: 2.7 };
const f = (x: number): string => x.toFixed(1);

function svg(k: Look, slowdown: number, follow: boolean): string {
  const line = lineAt(slowdown, follow);
  const o = outcome(line, slowdown);
  const y0 = k.h - 14;
  const y = (m: number) => y0 - m * k.perMin;
  const right = k.x0 + TASKS.length * k.step;
  const w = k.step - 1.2;
  const box = (i: number, from: number, to: number, cls: string) =>
    `<rect class="${cls}" x="${f(k.x0 + i * k.step)}" y="${f(y(to))}" width="${f(w)}" height="${f((to - from) * k.perMin)}"/>`;
  const bars = o.rows.map((r, i) => (r.copy === "none" ? box(i, 0, r.end, "cr-run") : box(i, 0, line, "cr-run") + box(i, line, r.end, r.copy === "won" ? "cr-won" : "cr-lost"))).join("");
  const axis = [0, 20, 40, 60, 80].map((m) => `<path class="cr-grid" d="M${k.x0} ${f(y(m))}H${right}"/><text x="${k.x0 - 6}" y="${f(y(m) + 4)}" text-anchor="end">${m}</text>`).join("");
  const big = `${o.copies} ${o.copies === 1 ? "copy" : "copies"} at minute ${Math.round(line)}`;
  return `<svg class="cr-${k.w > 400 ? "wide" : "narrow"}" viewBox="0 0 ${k.w} ${k.h}" role="img" aria-label="${big}, ${o.won} of them finish first, machine time ${signed(extra(o))}, the stage ends after ${Math.round(o.end)} minutes">
${axis}<text x="0" y="${f(y(70) + 4)}">min</text>${bars}<path class="cr-line" d="M${k.x0} ${f(y(line))}H${right}"/>
<text class="cr-big" x="${k.x0 + 8}" y="${f(y(70))}">${big}</text>
<text class="cr-more" x="${k.x0 + 8}" y="${f(y(62.5))}">${o.won} finish first, machine time ${signed(extra(o))}</text></svg>`;
}

export const drawing = (slowdown: number, follow: boolean): string => svg(WIDE, slowdown, follow) + svg(NARROW, slowdown, follow);

export const minutes = (slowdown: number): string => `${(median(TASKS.map((t) => t[1])) * slowdown).toFixed(1)} min`;

export function render(): string {
  return `<div data-part="drawing">${drawing(START, false)}</div>
<div class="cr-foot"><label class="cr-slow"><span>A usual task takes <output name="usual">${minutes(START)}</output></span><input type="range" name="slowdown" min="1" max="2" step="0.1" value="${START}" aria-label="Minutes a usual task takes" aria-valuetext="${minutes(START)}" disabled></label>
<fieldset><legend>Copy what is still running</legend>
<label><input type="radio" name="crowd-line" value="fixed" checked disabled> at minute ${FIXED}</label>
<label><input type="radio" name="crowd-line" value="follow" disabled> at ${TIMES} times today's median</label></fieldset></div>`;
}
