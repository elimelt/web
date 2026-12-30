// Markup for the row length figure: counted misses standing on the axis,
// measured times hanging from it, and the L1 that explains both.

import data from "./data.json" with { type: "json" };
import { SETS, WAYS, column, occupancy } from "./model.ts";

export const FROM = data.from;
export const TO = data.from + data.misses.length - 1;
export const START = 256;

const N = data.misses.length;
const TOP = { misses: 1.4, ns: 1.6 };
/** Blocks drawn on top of one another before a tower is cut off. */
const TALLEST = 20;
const CELL = { w: 10, h: 8 };

const pct = (x: number): string => `${x.toFixed(3)}%`;
/** The middle of size n on the axis, in percent of its width. */
export const place = (n: number): number => ((n - FROM + 0.5) / N) * 100;

const rect = (cls: string, x: number, y: number, h: number): string => `<rect class="${cls}" x="${x + 0.1}" y="${y.toFixed(2)}" width="0.8" height="${h.toFixed(2)}"/>`;

function missBars(): string {
  // What even a perfect layout misses, an eighth for each matrix, and the rest.
  return data.misses
    .map((m, k) => {
      const h = (m / TOP.misses) * 100, base = (Math.min(m, 0.25) / TOP.misses) * 100;
      return rect("rl-base", k, 100 - base, base) + (h - base > 1 ? rect("rl-extra", k, 100 - h, h - base) : "");
    })
    .join("");
}

const timeBars = (): string => data.ns.map((t, k) => rect("rl-time", k, 0, (t / TOP.ns) * 100)).join("");

const size = (row: number): string => {
  const whole = Math.floor(row), eighths = Math.round((row - whole) * 8);
  return `${whole}${["", "⅛", "¼", "⅜", "½", "⅝", "¾", "⅞"][eighths]}`;
};

export function words(n: number): string {
  const c = column(n);
  const each = c.least === c.most ? `${c.most}` : c.most - c.least === 1 ? `${c.least} or ${c.most}` : `${c.least} to ${c.most}`;
  const end = c.most > WAYS ? `where only ${WAYS} fit` : "and all of them fit";
  return `A row is ${size(c.row)} blocks long. The ${n} blocks of a column fall in <b>${c.sets} sets</b>, <b>${each}</b> in each, ${end}.`;
}

export const plain = (html: string): string => html.replace(/<[^>]+>/g, "");

export function values(n: number): { misses: string; ns: string } {
  return { misses: data.misses[n - FROM].toFixed(2), ns: data.ns[n - FROM].toFixed(2) };
}

/** How far a label at size n hangs to the left of its point, in percent of its own width: half, and less or more near an edge. */
const hang = (n: number): number => {
  const at = place(n);
  return at < 6 ? (50 * at) / 6 : at > 94 ? 50 + (50 * (at - 94)) / 6 : 50;
};
const at = (n: number): string => `left:${pct(place(n))};--hang:-${pct(hang(n))}`;

export const ticksHtml = (chosen: number): string =>
  [200, 224, 240, 256, 272, 288, 300]
    .map((n) => {
      const gap = Math.abs(n - chosen);
      return `<span${gap < 5 ? ' class="rl-under"' : gap < 12 ? ' class="rl-close"' : ""} style="${at(n)}">${n}</span>`;
    })
    .join("");

/** The chosen size on the axis, with each of its values at the end of its bar. */
export function markHtml(n: number): string {
  const v = values(n), k = n - FROM;
  return `<span class="rl-mark" style="${at(n)};--up:${(data.misses[k] / TOP.misses).toFixed(3)};--down:${(data.ns[k] / TOP.ns).toFixed(3)}"><b class="rl-up">${v.misses}</b><b class="rl-knob">${n}</b><b class="rl-down">${v.ns} ns</b></span>`;
}

/** A tower that goes on above the drawing fades out at its top. */
const fade = (count: number, k: number): string => (count > TALLEST && k >= TALLEST - 4 ? ` opacity="${((TALLEST - k) / 5).toFixed(1)}"` : "");

export function cacheSvg(n: number): string {
  const load = occupancy(n);
  const y = (k: number) => (TALLEST - 1 - k) * CELL.h;
  let cells = "";
  load.forEach((count, s) => {
    for (let k = 0; k < Math.min(count, TALLEST); k++) cells += `<rect class="${k < WAYS ? "rl-in" : "rl-out"}" x="${s * CELL.w + 1}" y="${y(k) + 1}" width="${CELL.w - 2}" height="${CELL.h - 2}"${fade(count, k)}/>`;
  });
  const edge = y(WAYS - 1);
  return `<defs><pattern id="rl-cells" width="${CELL.w}" height="${CELL.h}" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="${CELL.w - 2}" height="${CELL.h - 2}" class="rl-free"/></pattern></defs>
<rect x="0" y="${edge}" width="${SETS * CELL.w}" height="${WAYS * CELL.h}" fill="url(#rl-cells)"/>${cells}<path class="rl-edge" d="M0 ${edge}H${SETS * CELL.w}"/>`;
}

/** Towers too tall to draw say how many blocks they stand for. */
export const towers = (n: number): string =>
  occupancy(n)
    .map((count, s) => (count > TALLEST ? `<span style="left:${pct(((s + 1) / SETS) * 100)}">${count} blocks</span>` : ""))
    .join("");

export function render(): string {
  return `<div class="rl-chart" data-part="chart" role="slider" tabindex="0" aria-label="Rows and columns, N" aria-valuemin="${FROM}" aria-valuemax="${TO}" aria-valuenow="${START}">
<p class="rl-name">L1 misses per element, counted in a simulation</p>
<svg viewBox="0 0 ${N} 100" preserveAspectRatio="none" aria-hidden="true">${missBars()}</svg>
<div class="rl-axis" data-part="ticks">${ticksHtml(START)}</div>
<svg viewBox="0 0 ${N} 100" preserveAspectRatio="none" aria-hidden="true">${timeBars()}</svg>
<p class="rl-name">Time per element, measured on an Emerald Rapids VM</p>
<div class="rl-over" data-part="mark">${markHtml(START)}</div>
</div>
<p class="rl-words" data-part="words" aria-live="polite">${words(START)}</p>
<div class="rl-cache"><svg viewBox="0 0 ${SETS * CELL.w} ${TALLEST * CELL.h}" data-part="cache" role="img" aria-label="The 64 sets of the L1 and the blocks of one column in them">${cacheSvg(START)}</svg><div class="rl-over" data-part="towers">${towers(START)}</div></div>
<p class="rl-key"><span class="rl-k rl-k-in"></span>block within the 12 places of its set <span class="rl-k rl-k-out"></span>block beyond them. Sets 0 to 63 run from left to right.</p>`;
}
