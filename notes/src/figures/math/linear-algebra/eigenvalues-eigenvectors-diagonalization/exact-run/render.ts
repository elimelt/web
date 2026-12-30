// Markup for the exact run: size against step on a log scale, one dot a step.

import { esc } from "#lib/format.ts";
import { GOAL, LAST, LOG_PHI, MAX_CHARS, START, run, type Run } from "./model.ts";

export const MOST = 60; // digits on the slider
const TOP = 6, FLOOR = -26; // powers of ten: one scale for every number

const x = (k: number): number => (k / LAST) * 100;
const y = (log: number): number => ((TOP - log) / (TOP - FLOOR)) * 100;
const pct = (v: number): string => `${v.toFixed(2)}%`;
const power = (n: number): string => (n === 0 ? "1" : `10<sup>${n < 0 ? "\u2212" : ""}${Math.abs(n)}</sup>`);

export function size(log: number): string {
  if (log === -Infinity) return "exactly 0";
  if (log > -3 && log < 3) return String(Number((10 ** log).toPrecision(2)));
  let e = Math.floor(log);
  let m = (10 ** (log - e)).toFixed(1);
  if (m === "10.0") [m, e] = ["1.0", e + 1];
  return `${m} \u00d7 ${power(e)}`;
}

/** A component, one mark a step, and its factor written on the free side of its line. */
function piece(cls: string, words: string, at0: number, slope: number, cross = 0): string {
  const log = (k: number) => at0 + slope * k;
  let marks = "";
  for (let k = 0; k <= LAST; k++) if (log(k) <= TOP && log(k) >= FLOOR) marks += `<b class="${cls}" style="left:${pct(x(k))};top:${pct(y(log(k)))}"></b>`;
  // The growing piece may enter the plot late, and then the room is to its left.
  const enter = slope > 0 ? Math.max(0, (FLOOR - at0) / slope) : 0;
  const left = enter > 55;
  // Where the lines cross early, its name would lie on the other one: write it past the crossing.
  const at = slope < 0 ? 64 : enter + (left ? 9 : at0 > -12 ? Math.max(5, cross + 7) : 5);
  if (at > LAST - 8 || log(at) > TOP) return marks;
  return `${marks}<span class="xr-name ${cls}${left ? " xr-left" : ""}" style="left:${pct(x(at))};top:${pct(y(log(at)))}">${words}</span>`;
}

export function plotHtml(r: Run): string {
  const dots = r.terms
    .slice(0, LAST + 1)
    .map((t, k) => {
      if (t.log > TOP || (t.log < FLOOR && t.log !== -Infinity)) return "";
      const zero = t.log === -Infinity;
      const cls = [t.negative && "xr-neg", zero && "xr-zero", k === r.turn && "xr-turn"].filter(Boolean).join(" ");
      return `<i${cls ? ` class="${cls}"` : ""} style="left:${pct(x(k))};top:${zero ? "100%" : pct(y(t.log))}"></i>${zero ? `<em style="left:${pct(x(k))}">0</em>` : ""}`;
    })
    .join("");
  return `${piece("xr-shrinking", "\u00d7 \u22120.618 per step", r.shrinking, -LOG_PHI)}${piece("xr-growing", "\u00d7 1.618 per step", r.growing, LOG_PHI, (r.shrinking - r.growing) / (2 * LOG_PHI))}${dots}`;
}

export function verdictHtml(r: Run): string {
  const at = r.terms[r.turn].log;
  if (r.turn === 0) return `No later number is smaller than the starting 1.`;
  const lead = at === -Infinity ? `It reaches 0 at step <b>${r.turn}</b>` : `Smallest at step <b>${r.turn}</b>, where it is ${size(at)}`;
  return `${lead}. ${r.turn >= GOAL ? `<b class="xr-done">Step ${GOAL} is reached before it turns.</b>` : "After that it grows."}`;
}

export const digitsText = (n: number): string => `${n} digit${n === 1 ? "" : "s"} after the point`;

export function render(): string {
  const r = run(START)!;
  const rows = [5, 0, -5, -10, -15, -20, -25].map((n) => `<span class="xr-y" style="top:${pct(y(n))}"><b>${power(n)}</b></span>`).join("");
  const cols = [0, 20, 40, 60, 80, 100, 120].map((k) => `<span class="xr-x${k === GOAL ? " xr-goal" : ""}" style="left:${pct(x(k))}"><b>${k === 0 ? "step 0" : k}</b></span>`).join("");
  return `<label class="xr-number"><span>1, then</span><input type="text" name="number" value="${esc(START)}" aria-label="Second number, a decimal" maxlength="${MAX_CHARS}" inputmode="text" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" disabled></label>
<label class="xr-digits"><input type="range" name="digits" min="0" max="${MOST}" value="${r.digits}" aria-label="Correct digits of (1 \u2212 \u221a5)/2 after the point" disabled><output data-part="count">${digitsText(r.digits)}</output></label>
<div class="xr-chart"><p class="xr-title">Size of each number <span><i></i> positive <i class="xr-neg"></i> negative</span></p><div class="xr-frame">${rows}${cols}<div class="xr-plot" data-part="plot">${plotHtml(r)}</div></div></div>
<p class="xr-foot"><span data-part="verdict" aria-live="polite">${verdictHtml(r)}</span><label class="xr-show" data-part="show"><input type="checkbox" name="pieces" checked disabled> draw both components</label></p>`;
}
