// Two skylines over the same 256 places. Upward: the number drawn for each key. Downward: the comparisons it takes
// to find the key there, on one scale for both structures and all states.

import { MOST, N, PAINT, SEED, draw, list, treap, type How, type Side } from "../model.ts";

export const draws = draw(SEED);
export const START: { how: How; count: number } = { how: "highest", count: 128 };

/** Pixels above the base line, and per comparison below it. */
const UP = 70;
const PER = 1.1;
const TALL = Math.max(...draws.heights);
const ROOM = { list: 146, treap: 46 };
const full = { list: list(draws, "random", 0).mean, treap: treap(draws, "random", 0).mean };

const bars = (side: Side, scale: number, there: boolean): string =>
  side.drawn.map((v, k) => (side.there[k] === there ? `M${k} ${UP}v${(-v * scale).toFixed(1)}h1V${UP}z` : "")).join("");

export function skylineSvg(kind: "list" | "treap", side: Side): string {
  const scale = kind === "list" ? UP / TALL : UP;
  const below = `M0 ${UP}${side.cost.map((c) => `V${(UP + c * PER).toFixed(1)}h1`).join("")}V${UP}z`;
  const y = (k: number) => (UP - side.drawn[k] * scale).toFixed(1);
  const steps = side.stairs.map((k, i) => (i ? `H${k}V${y(k)}` : `M${k} ${y(k)}`)).join("") + (side.stairs.length ? `H${side.stairs[side.stairs.length - 1] + 1}` : "");
  return `<path class="sk-gone" fill="${PAINT.faint}" d="${bars(side, scale, false)}" /><path class="sk-there" fill="${PAINT.ink}" d="${bars(side, scale, true)}" /><path class="sk-cost" fill="${PAINT.search}" d="${below}" /><path class="sk-steps" fill="none" stroke="${PAINT.ink}" vector-effect="non-scaling-stroke" d="${steps}" />`;
}

export const meanHtml = (kind: "list" | "treap", side: Side, count: number): string =>
  `<b>${side.mean.toFixed(1)}</b> comparisons on average${count ? `<span class="sk-was">, ${full[kind].toFixed(1)} before</span>` : ""}`;

export const countText = (count: number): string => `${count} of ${N} deleted`;

export function both(how: How, count: number): { list: Side; treap: Side } {
  return { list: list(draws, how, count), treap: treap(draws, how, count) };
}

function panel(kind: "list" | "treap", side: Side, name: string, drawn: string): string {
  const h = UP + ROOM[kind];
  const marks = [25, 50, 100].filter((c) => c * PER < ROOM[kind]);
  const lines = marks.map((c) => `<span class="sk-mark" style="top:${UP + c * PER}px">${c}</span>`).join("");
  return `<div class="sk-panel">
<p class="sk-name"><span>${name}</span> <span data-part="${kind}-mean" aria-live="polite">${meanHtml(kind, side, START.count)}</span></p>
<div class="sk-plot" style="height:${h}px"><svg data-part="${kind}" viewBox="0 0 ${N} ${h}" preserveAspectRatio="none" aria-hidden="true">${skylineSvg(kind, side)}</svg>${lines}</div>
<p class="sk-axis">Up: ${drawn}. Down: <span>comparisons to find the key there</span>.</p>
</div>`;
}

export function render(): string {
  const s = both(START.how, START.count);
  const option = (how: How, words: string) => `<label><input type="radio" name="how" value="${how}"${how === START.how ? " checked" : ""} disabled> ${words}</label>`;
  return `<div class="sk-controls"><fieldset><legend>Delete</legend>${option("random", "random keys")}${option("highest", "the highest")}${option("staircase", "the highest, except a staircase")}</fieldset>
<label class="sk-count"><input type="range" name="count" min="0" max="${MOST}" step="4" value="${START.count}" aria-label="Number of keys deleted" disabled> <output data-part="count">${countText(START.count)}</output></label></div>
${panel("list", s.list, "Skip list", "height drawn")}
${panel("treap", s.treap, "Treap", "priority drawn")}`;
}
