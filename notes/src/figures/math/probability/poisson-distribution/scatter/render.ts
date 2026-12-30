// Markup: two rectangles of points, and below them how many cells hold 0, 1, 2, ... points.

import { CELLS, COLUMNS, HEIGHT, POINTS, POISSON, ROWS, WIDTH, byChance, cells, keptApart, pairs, tally, type Point } from "./model.ts";

/** Two ordinary draws: close to the average number of empty cells for each program. */
export const START = { apart: 3, chance: 4 };
/** The bars run to this many cells. */
const SCALE = 30;
const GROUPS = ["no point", "1 point", "2 points", "3 points", "4 or more"];

export const dots = (points: readonly Point[]): string => points.map(([x, y]) => `M${x.toFixed(1)} ${y.toFixed(1)}h0`).join("");

/** The empty cells, as one path. */
export function empties(held: readonly number[]): string {
  const w = WIDTH / COLUMNS;
  const h = HEIGHT / ROWS;
  return held.map((k, i) => (k ? "" : `M${(i % COLUMNS) * w} ${Math.floor(i / COLUMNS) * h}h${w}v${h}h${-w}z`)).join("");
}

export const width = (n: number): string => `${Math.min(100, (n / SCALE) * 100).toFixed(2)}%`;

export function summary(held: readonly number[]): string {
  const p = pairs(held);
  return `<b>${tally(held)[0]}</b> cells empty, <b>${p}</b> ${p === 1 ? "pair shares" : "pairs share"} a cell`;
}

const grid = (() => {
  let d = "";
  for (let c = 1; c < COLUMNS; c++) d += `M${(c * WIDTH) / COLUMNS} 0V${HEIGHT}`;
  for (let r = 1; r < ROWS; r++) d += `M0 ${(r * HEIGHT) / ROWS}H${WIDTH}`;
  return d;
})();

const pane = (side: string, points: readonly Point[]): string =>
  `<svg viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true"><g class="ps-cells"><path class="ps-empty" data-part="${side}-empty" d="${empties(cells(points))}"/><path class="ps-grid" d="${grid}"/></g><path class="ps-dots" data-part="${side}-dots" d="${dots(points)}"/>${side === "left" ? '<path class="ps-aim" data-part="aim" d=""/>' : ""}</svg>`;

export function render(): string {
  const left = keptApart(START.apart);
  const right = byChance(START.chance);
  const a = cells(left);
  const b = cells(right);
  const rows = GROUPS.map((name, i) => {
    const bar = (side: string, n: number) => `<i class="ps-${side}" data-part="${side}-bar-${i}" style="width:${width(n)}"></i>`;
    const number = (side: string, n: number) => `<b class="ps-${side}" data-part="${side}-count-${i}">${n}</b>`;
    return `<div class="ps-row"><span>${name}</span><div class="ps-bars">${bar("left", tally(a)[i])}${bar("right", tally(b)[i])}<i class="ps-law" style="left:${width(POISSON[i])}"></i></div>${number("left", tally(a)[i])}${number("right", tally(b)[i])}<b>${POISSON[i].toFixed(1)}</b></div>`;
  }).join("");
  return `<div class="ps-panes">
<div class="ps-side ps-left"><p class="ps-title" data-part="title">Kept apart by a program</p>
<div class="ps-pane" data-part="pane">${pane("left", left)}</div>
<p class="ps-sum" data-part="left-sum" aria-live="polite">${summary(a)}</p>
<p class="ps-buttons"><button type="button" name="own" disabled>Place ${POINTS} yourself</button><button type="button" name="apart" disabled>Another set kept apart</button></p></div>
<div class="ps-side ps-right" data-part="right"><p class="ps-title">Placed by chance</p>
<div class="ps-pane">${pane("right", right)}</div>
<p class="ps-sum" data-part="right-sum" aria-live="polite">${summary(b)}</p>
<p class="ps-buttons"><button type="button" name="chance" disabled>Another set by chance</button></p></div>
</div>
<div class="ps-chart" data-part="chart" role="group" aria-label="How many of the ${CELLS} cells hold no point, one, two and so on">
<p class="ps-row ps-head"><span>Cells with</span><span></span><b class="ps-left" data-part="key">kept apart</b><b class="ps-right">by chance</b><b>Poisson<i class="ps-tick"></i></b></p>
${rows}
<p class="ps-usual">Of 100 sets placed by chance, 96 have 11 to 18 empty cells, and 96 have 12 to 29 pairs of points that share a cell.</p></div>`;
}
