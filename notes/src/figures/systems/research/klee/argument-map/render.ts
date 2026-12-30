// Markup of the argument map. Shared by the build and the browser.

import { count, esc } from "#lib/format.ts";
import { N, PATHS, chars, kind, pathOf, text } from "./model.ts";

export const CELL = 3;
export const LEFT = 30;
export const TOP = 24;
export const WINDOW = 9;
const SIDE = N * CELL;
const LOUPE = 17;

export interface State {
  at: [number, number];
  /** How often each path was hit, and how many random arguments were tested. */
  hits: number[];
  thrown: number;
  marks: Set<number>;
}

export const start = (): State => ({ at: [90, 91], hits: PATHS.map(() => 0), thrown: 0, marks: new Set() });

const printable = (c: number) => c > 32 && c < 127;
const name = (c: number): string => (c === 0 ? "end" : c === 32 ? "␣" : printable(c) ? String.fromCharCode(c) : "·");
/** An argument as a reader could type it, control characters as \x07. */
const show = (s: string): string => chars(s).map((c) => (c >= 32 && c < 127 ? String.fromCharCode(c) : `\\x${c.toString(16).padStart(2, "0")}`)).join("");

function runs(set: boolean[]): [number, number][] {
  const out: [number, number][] = [];
  set.forEach((ok, i) => {
    if (!ok) return;
    if (i && set[i - 1]) out[out.length - 1][1]++;
    else out.push([i, 1]);
  });
  return out;
}

const regions = PATHS.map((p) => {
  const d = runs(p.sets[1]).flatMap(([y, h]) => runs(p.sets[0]).map(([x, w]) => `M${x * CELL} ${y * CELL}h${w * CELL}v${h * CELL}h${-w * CELL}z`)).join("");
  return `<path class="am-${kind(p)}" d="${d}"/>`;
}).join("");

const gaps = Array.from({ length: N + 1 }, (_, i) => `M${i * CELL} 0v${SIDE}M0 ${i * CELL}h${SIDE}`).join("");
const mid = (c: number) => (c + 0.5) * CELL;
const TICKS: [number, string][] = [[0, "end"], [48, "0"], [65, "A"], [91.5, "[ \\"], [122, "z"]];

export const marksD = (marks: Iterable<number>): string => {
  let d = "";
  for (const m of marks) d += `M${Math.floor(m / N) * CELL} ${(m % N) * CELL}h3v3h-3z`;
  return d;
};

export const corner = (c: number): number => Math.max(0, Math.min(N - WINDOW, c - (WINDOW >> 1)));
export const frame = ([x, y]: [number, number]) => ({ x: corner(x) * CELL, y: corner(y) * CELL });

function map(state: State): string {
  const f = frame(state.at);
  const ticks = TICKS.map(([c, t]) => `<text x="${mid(c)}" y="-6" text-anchor="middle">${esc(t)}</text>`).join("") + TICKS.map(([c, t]) => (t === "[ \\" ? `<text x="-6" y="${mid(90)}" text-anchor="end">[</text><text x="-6" y="${mid(94)}" text-anchor="end">\\</text>` : `<text x="-6" y="${mid(c) + 3.5}" text-anchor="end">${esc(t)}</text>`)).join("");
  return `<svg class="am-map" data-part="map" tabindex="0" role="group" aria-label="Map of all arguments of two characters. Arrow keys move the chosen one." viewBox="${-LEFT} ${-TOP} ${SIDE + LEFT + 2} ${SIDE + TOP + 2}">
<g class="am-ticks">${ticks}</g>
<g data-part="field">${regions}<path class="am-marks" data-part="marks" d="${marksD(state.marks)}"/><path class="am-gaps" d="${gaps}"/></g>
<g class="am-names"><text x="135" y="120" text-anchor="middle">two ordinary characters:</text><text x="135" y="136" text-anchor="middle">15,625 arguments, one path</text>
<text class="am-red" x="8" y="${91 * CELL - 5}">ends in [: reads past the end</text>
<text class="am-red" x="${91 * CELL - 6}" y="11" text-anchor="end">[ alone: reads past the end</text>
<text class="am-blue" x="${91 * CELL - 6}" y="334" text-anchor="end">starts with [</text>
<text class="am-purple" x="${93 * CELL + 5}" y="334">starts with \\</text></g>
<rect class="am-frame" data-part="frame" x="${f.x}" y="${f.y}" width="${WINDOW * CELL}" height="${WINDOW * CELL}"/>
</svg>`;
}

export function loupe(state: State): string {
  const [cx, cy] = state.at;
  const x0 = corner(cx);
  const y0 = corner(cy);
  const range = [...Array(WINDOW).keys()];
  const cells = range.flatMap((j) => range.map((i) => {
    const [a, b] = [x0 + i, y0 + j];
    const box = `x="${i * LOUPE + 1}" y="${j * LOUPE + 1}" width="${LOUPE - 2}" height="${LOUPE - 2}" rx="2"`;
    const dot = state.marks.has(a * N + b) ? `<circle cx="${(i + 0.5) * LOUPE}" cy="${(j + 0.5) * LOUPE}" r="3"/>` : "";
    return `<rect class="am-${kind(PATHS[pathOf(a, b)])}" ${box}/>${dot}`;
  })).join("");
  const labels = range.map((i) => `<text x="${(i + 0.5) * LOUPE}" y="-5" text-anchor="middle"${x0 + i === cx ? ' class="am-on"' : ""}>${esc(name(x0 + i))}</text><text x="-6" y="${(i + 0.5) * LOUPE + 4}" text-anchor="end"${y0 + i === cy ? ' class="am-on"' : ""}>${esc(name(y0 + i))}</text>`).join("");
  const side = WINDOW * LOUPE;
  return `<svg class="am-loupe" data-part="loupe" aria-hidden="true" viewBox="-26 -18 ${side + 28} ${side + 20}">${cells}${labels}<rect class="am-chosen" x="${(cx - x0) * LOUPE}" y="${(cy - y0) * LOUPE}" width="${LOUPE}" height="${LOUPE}" rx="3"/></svg>`;
}

export function readout(state: State): string {
  const p = PATHS[pathOf(...state.at)];
  const s = text(state.at);
  const what = p.crash !== null ? `reads past the end at line ${p.crash}` : "returns safely";
  const size = p.size === 1 ? "No other argument satisfies this." : s === "" ? "The second character is never read." : `${count(p.size)} arguments satisfy this.`;
  return `<p class="am-arg"><code>${s ? esc(show(s)) : "the empty argument"}</code> <span class="${p.crash !== null ? "am-bad" : ""}">${what}</span></p>
<p class="am-label">Path condition</p>
<ul class="am-cond">${p.conditions.map((c) => `<li><code>${esc(c.text)}</code> <span>line ${c.line}</span></li>`).join("")}</ul>
<p class="am-size">${size}</p>`;
}

export const reached = (state: State): string => {
  const n = state.hits.filter(Boolean).length;
  return state.thrown ? `${count(state.thrown)} tested, <b>${n} of 13</b> paths reached` : "The 13 paths and the number of arguments that take each";
};

export function board(state: State): string {
  const now = pathOf(...state.at);
  return PATHS.map((p, i) => {
    const hit = state.hits[i];
    const label = p.pick === "" ? "empty" : p.pick;
    const below = state.thrown ? (hit ? `hit ${count(hit)}×` : "missed") : "";
    return `<button type="button" value="${i}" class="${state.thrown && !hit ? "am-missed" : ""}" aria-pressed="${i === now}"><i class="am-${kind(p)}"></i><code>${esc(label)}</code><b>${count(p.size)}</b><small>${below}</small></button>`;
  }).join("");
}

/** What stands beside the listing, and what stands under both. */
export function render(): { top: string; board: string } {
  const state = start();
  const top = `${map(state)}
<div class="am-look"><div data-part="near">${loupe(state)}</div><div class="am-readout" data-part="readout" aria-live="polite">${readout(state)}</div></div>`;
  const below = `<p class="am-throw"><span data-part="reached" aria-live="polite">${reached(state)}</span><button type="button" name="throw" disabled>Test 1,000 random arguments</button></p>
<div class="am-paths" data-part="paths">${board(state)}</div>`;
  return { top, board: below };
}
