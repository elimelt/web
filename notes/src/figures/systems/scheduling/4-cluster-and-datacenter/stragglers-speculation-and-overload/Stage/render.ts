// Markup of the stage: sixty bars, shortest task first, and beside them the
// machine time used, on the same vertical axis of minutes.

import { TASKS, extra, outcome } from "./model.ts";

export const TOP = 80;
export const START = 40;

export interface Look {
  w: number; h: number; x0: number; step: number; y0: number; perMin: number;
  pill: number; zero: number; perPct: number; ticks: number[];
}
export const WIDE: Look = { w: 640, h: 342, x0: 30, step: 6.9, y0: 308, perMin: 3.55, pill: 474, zero: 530, perPct: 1.75, ticks: [0, 25, 50] };
export const NARROW: Look = { w: 344, h: 358, x0: 24, step: 3.3, y0: 326, perMin: 3.75, pill: 249, zero: 289, perPct: 0.95, ticks: [0, 50] };

const f = (x: number): string => x.toFixed(1);
export const signed = (x: number): string => {
  const p = Math.round(100 * x);
  return p > 0 ? `+${p}%` : p < 0 ? `−${-p}%` : "0%";
};

export function svg(k: Look, line: number, rule: number, seen: [number, number]): string {
  const y = (m: number) => k.y0 - m * k.perMin;
  const xm = (e: number) => k.zero + 100 * e * k.perPct;
  const o = outcome(line, 1, rule);
  const right = k.x0 + TASKS.length * k.step;
  const w = k.step - (k.step > 5 ? 1.4 : 0.8);
  const box = (i: number, from: number, to: number, cls: string) =>
    `<rect class="${cls}" x="${f(k.x0 + i * k.step)}" y="${f(y(to))}" width="${f(w)}" height="${f(Math.max(0, (to - from) * k.perMin))}"/>`;
  const bars = o.rows
    .map((r, i) =>
      r.copy === "none" ? box(i, 0, r.end, "st-run") : box(i, 0, line, "st-run") + box(i, line, r.end, r.copy === "won" ? "st-won" : "st-lost") + (r.first > r.end ? box(i, r.end, r.first, "st-saved") : ""),
    )
    .join("");
  const axis = [0, 20, 40, 60, 80].map((m) => `<path class="st-grid" d="M${k.x0} ${f(y(m))}H${f(right)}"/><text x="${k.x0 - 6}" y="${f(y(m) + 4)}" text-anchor="end">${m}</text>`).join("");
  const curve: string[] = [];
  for (let m = 0; m <= TOP; m += 0.5) curve.push(`${f(xm(extra(outcome(m, 1, rule))))} ${f(y(m))}`);
  const id = `st-seen-${k.w}`;
  const now = extra(o);
  const above = line > 70;
  return `<svg class="st-${k.w > 400 ? "wide" : "narrow"}" viewBox="0 0 ${k.w} ${k.h}">
<g aria-hidden="true">${axis}<text x="0" y="${f(y(TOP) - 9)}">min</text>${bars}
<text class="st-big" x="${k.x0 + 8}" y="${f(y(TOP) - 8)}">${k.w > 400 ? "The stage ends" : "Ends"} after ${Math.round(o.end)} min</text>
<path class="st-end" d="M${k.x0} ${f(y(o.end))}H${f(right)}"/>
<text x="${k.x0}" y="${k.y0 + 15}">${TASKS.length} tasks, by minutes needed</text>
${k.ticks.map((p) => `<path class="st-grid" d="M${f(xm(p / 100))} ${f(y(TOP))}V${k.y0}"/><text x="${f(xm(p / 100))}" y="${k.y0 + 15}" text-anchor="middle">${p ? `+${p}%` : 0}</text>`).join("")}
<text class="st-name" x="${k.w - 2}" y="${k.h - 2}" text-anchor="end">extra machine time</text>
<clipPath id="${id}"><rect x="0" y="${f(y(seen[1]) - 1)}" width="${k.w}" height="${f((seen[1] - seen[0]) * k.perMin + 2)}"/></clipPath>
<path class="st-curve" clip-path="url(#${id})" d="M${curve.join("L")}"/>
<path class="st-line" d="M${k.x0} ${f(y(line))}H${k.w - 4}"/>
<circle class="st-dot" cx="${f(xm(now))}" cy="${f(y(line))}" r="4.5"/>
<text class="st-now" x="${f(xm(now) + (now > 0.3 ? 6 : 8))}" y="${f(y(line) + (above ? 17 : -8))}" text-anchor="${now > 0.3 ? "end" : "start"}">${signed(now)}</text></g>
<g class="st-pill" role="slider" tabindex="0" aria-label="Minute at which copies start" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="${TOP}" aria-valuenow="${line}" aria-valuetext="${line} minutes: ${say(line, rule)}">
<rect class="st-reach" x="${k.pill - 26}" y="${f(y(line) - 22)}" width="52" height="44"/>
<rect class="st-grip" x="${k.pill - 22}" y="${f(y(line) - 12)}" width="44" height="24" rx="12"/>
<text x="${k.pill}" y="${f(y(line) + 4.5)}" text-anchor="middle">${line % 1 ? line.toFixed(1) : line} min</text></g></svg>`;
}

/** One sentence for a screen reader. */
export function say(line: number, rule: number): string {
  const o = outcome(line, 1, rule);
  return `the stage ends after ${Math.round(o.end)} minutes, ${o.copies} copies, ${o.won} of them first, machine time ${signed(extra(o))}`;
}

export function readout(line: number, rule: number): string {
  const o = outcome(line, 1, rule);
  if (!o.copies) return "No task gets a copy.";
  const lost = o.copies - o.won;
  return `${o.copies} ${o.copies === 1 ? "copy" : "copies"}: <i class="st-won"></i> ${o.won} finish${o.won === 1 ? "es" : ""} first, <i class="st-lost"></i> ${lost} ${lost === 1 ? "doesn't" : "don't"}`;
}

export function drawing(line: number, rule: number, seen: [number, number]): string {
  return svg(WIDE, line, rule, seen) + svg(NARROW, line, rule, seen);
}

export function render(line = START): string {
  return `<div data-part="drawing">${drawing(line, 0, [0, TOP])}</div>
<div class="st-foot"><p data-part="readout">${readout(line, 0)}</p>
<label><input type="checkbox" name="rule" disabled> copy only where a fresh run would finish sooner</label></div>`;
}
