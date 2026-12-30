// Markup for the wire: the one the reader bends, how often it crosses in all
// throws beside a straight one, and six throws of it.

import { LINKS, bent, crossings, random, tally, thrown, throwsFrom, type Tally, type Throw, type Wire } from "./model.ts";

export const START = 0.5;
export const SEED = 1;
/** The bench the wire is bent on: its size, and drawing units per board. */
export const BENCH = { width: 270, height: 220, board: 62 };
/** One throw's piece of floor. */
const TILE = { width: 110, height: 156, board: 30 };
/** Columns of the chart: 0 to 7 crossings, then 8 or more. */
const COLUMNS = 9;

const fix = (v: number): string => String(Math.round(v * 10) / 10);
const path = (w: Wire, k: number, x: number, y: number): string => w.map((p, i) => `${i ? "L" : "M"}${fix(x + p[0] * k)} ${fix(y + p[1] * k)}`).join("");
const halves = (w: Wire): [Wire, Wire] => [w.slice(0, LINKS / 2 + 1), w.slice(LINKS / 2)];

export interface Drawn { first: string; second: string }
export function onBench(w: Wire): Drawn & { whole: string } {
  const [a, b] = halves(w);
  const at = (part: Wire) => path(part, BENCH.board, BENCH.width / 2, BENCH.height / 2);
  return { first: at(a), second: at(b), whole: at(w) };
}

export interface Landed extends Drawn { dots: string; count: [number, number] }
export function onFloor(wire: Wire, t: Throw): Landed {
  const w = thrown(wire, t);
  const [a, b] = halves(w);
  // Joints are at whole numbers, and the middle of the tile is half way between two.
  const x = TILE.width / 2, y = TILE.height / 2 - 0.5 * TILE.board;
  const moved = crossings(w.map(([px, py]) => [px, py + 0.5]));
  const at = (part: Wire) => path(part.map(([px, py]) => [px, py + 0.5]), TILE.board, x, y);
  const second = moved.filter((c) => c.link >= LINKS / 2).length;
  return {
    first: at(a),
    second: at(b),
    dots: moved.map((c) => `<circle cx="${fix(x + c.x * TILE.board)}" cy="${fix(y + c.y * TILE.board)}" r="3.4"/>`).join(""),
    count: [moved.length - second, second],
  };
}

export const sum = ([a, b]: [number, number]): string => `<b class="bw-one">${a}</b> + <b class="bw-two">${b}</b> = ${a + b}`;

export function columns(t: Tally): number[] {
  const out = Array.from({ length: COLUMNS }, (_, c) => t.share[c] ?? 0);
  out[COLUMNS - 1] += t.share.slice(COLUMNS).reduce((s, v) => s + v, 0);
  return out;
}
/** What the last column holds when it isn't empty: where its own counts average. */
export function rest(t: Tally): string {
  const share = t.share.slice(COLUMNS - 1).reduce((s, v) => s + v, 0);
  if (share < 0.0005) return "";
  const mean = t.share.reduce((s, v, c) => (c < COLUMNS - 1 ? s : s + c * v), 0) / share;
  return `last bar: ${COLUMNS - 1} or more, average ${mean.toFixed(1)}`;
}
export const percent = (share: number): string => (share < 0.005 ? "" : `${Math.round(share * 100)}%`);
export const said = (shares: number[]): string => shares.map((s, c) => (s < 0.005 ? "" : `${c}${c === COLUMNS - 1 ? " or more" : ""}: ${percent(s)}`)).filter(Boolean).join(", ");
export const averages = (t: Tally): string => `<b class="bw-one">${t.first.toFixed(2)}</b> + <b class="bw-two">${t.second.toFixed(2)}</b> = <b>${(t.first + t.second).toFixed(2)}</b>`;

/** The turns a slider position stands for, in words. */
export const turned = (turns: number): string => (turns === 0 ? "straight" : turns === 0.5 ? "half a turn" : turns === 1 ? "one full turn" : `${turns} turns`);

const straight = columns(tally(bent(0)));
/** Where a column's label stands: over its bar, and over the straight wire's. */
export const above = (share: number, c: number): string => (Math.max(share, straight[c]) * 100).toFixed(1);

/** Joints on a tile, the middle of which lies half way between two. */
export const JOINTS = Array.from({ length: 6 }, (_, k) => TILE.height / 2 + (k - 2.5) * TILE.board);
const joints = JOINTS.map((y) => `<path class="bw-joint" d="M0 ${y}H${TILE.width}"/>`).join("");

export function render(): string {
  const wire = bent(START);
  const b = onBench(wire);
  const now = tally(wire), still = straight;
  const mine = columns(now);
  const throws = throwsFrom(random(SEED), 6);
  const bars = still.map((s, c) => `<div class="bw-column"><i class="bw-bar" data-part="bar${c}" style="height:${(mine[c] * 100).toFixed(1)}%"></i>${s ? `<i class="bw-ghost" style="height:${(s * 100).toFixed(1)}%"></i>` : ""}<output data-part="says${c}" style="bottom:${above(mine[c], c)}%">${percent(mine[c])}</output></div>`).join("");
  const ticks = still.map((_, c) => `<span>${c}${c === COLUMNS - 1 ? "+" : ""}</span>`).join("");
  const tiles = throws.map((t, k) => {
    const d = onFloor(wire, t);
    return `<figure data-part="tile${k}"><svg viewBox="0 0 ${TILE.width} ${TILE.height}" aria-hidden="true">${joints}<path class="bw-first" d="${d.first}"/><path class="bw-second" d="${d.second}"/><g class="bw-dots">${d.dots}</g></svg><figcaption>${sum(d.count)}</figcaption></figure>`;
  }).join("");
  const mid = BENCH.height / 2, half = BENCH.board / 2;
  return `<div class="bw-top">
<div class="bw-bench"><svg viewBox="0 0 ${BENCH.width} ${BENCH.height}" data-part="bench" role="img" aria-label="The wire, one half blue and thick, the other purple and thin">
<path class="bw-ruler" d="M14 ${mid - half}h8M18 ${mid - half}V${mid + half}M14 ${mid + half}h8"/><text class="bw-ruled" transform="translate(12 ${mid}) rotate(-90)" text-anchor="middle">one board</text>
<path class="bw-first" data-part="first" d="${b.first}"/><path class="bw-second" data-part="second" d="${b.second}"/><path class="bw-grip" data-part="grip" d="${b.whole}"/></svg>
<label><span>Bend</span><input type="range" name="turns" min="0" max="2" step="0.05" value="${START}" aria-valuetext="${turned(START)}" disabled><output name="turned">${turned(START)}</output></label></div>
<div class="bw-chart"><p>How often each number of crossings comes up, over all throws</p>
<div class="bw-bars" role="img" data-part="bars" aria-label="Your wire: ${said(mine)}. Straight wire: ${said(still)}.">${bars}</div>
<div class="bw-ticks" aria-hidden="true">${ticks}</div><div class="bw-balance"><i aria-hidden="true"></i><span aria-hidden="true">average</span><output data-part="rest">${rest(now)}</output></div>
<p class="bw-key"><span><i class="bw-solid"></i>this wire, average <output name="averages">${averages(now)}</output></span><span><i class="bw-dashed"></i>straight wire, average <b>2.00</b></span></p></div>
</div>
<div class="bw-floor">${tiles}</div>
<p class="bw-again"><button type="button" data-part="again" disabled>Throw again</button> <span>Six throws, with the crossings of the <b class="bw-one">blue</b> and the <b class="bw-two">purple</b> half.</span></p>`;
}
