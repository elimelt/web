// Markup for the three puzzles: the grid with the number of vertices made of
// each cell, and what the search answers.

import { PUZZLES, best, enough, find, name, search, type Cell, type Puzzle } from "./model.ts";

const U = 28;
/** The widest puzzle sets the width for all, so that a cell has one size. */
const W = Math.max(...PUZZLES.map((p) => p.rows[0].length)) * U + 2;
const x = (c: Cell): number => c[1] * U + 1;
const y = (c: Cell): number => c[0] * U + 1;

const flag = (c: Cell): string => `<path class="vm-flag" d="M${x(c) + 5} ${y(c) + 13}V${y(c) + 3}l9 3.2-9 3.2"/>`;
const bridge = (c: Cell): string => {
  const planks = [4, 9, 14, 19, 24].map((d) => `M${x(c) + d} ${y(c) + 2}v4M${x(c) + d} ${y(c) + U - 6}v4`).join("");
  return `<path class="vm-bridge" d="M${x(c)} ${y(c) + 4}h${U}M${x(c)} ${y(c) + U - 4}h${U}${planks}"/>`;
};

export function gridSvg(p: Puzzle, choice: number): string {
  const { made } = search(p, choice);
  let under = "";
  let over = "";
  p.rows.forEach((row, r) =>
    [...row].forEach((what, c) => {
      const cell: Cell = [r, c];
      const n = made.get(name(cell));
      const box = `x="${x(cell)}" y="${y(cell)}" width="${U}" height="${U}"`;
      if (what === "#") under += `<rect class="vm-wall" ${box}/>`;
      if (n) under += `<rect class="vm-made" ${box}/>`;
      over += `<rect class="vm-line" ${box}/>`;
      if (what === "F") over += flag(cell);
      if (what === "B") over += bridge(cell);
      if (n) over += `<text x="${x(cell) + U / 2}" y="${y(cell) + (what === "F" ? 23 : 18.5)}">${n}</text>`;
      else if (what === "E") over += `<text class="vm-out" x="${x(cell) + U / 2}" y="${y(cell) + 18}">out</text>`;
    }),
  );
  const s = find(p.rows, "S");
  over += `<circle class="vm-start" cx="${x(s) + U / 2}" cy="${y(s) + U / 2}" r="11"/>`;
  if (p.rows.some((row) => row.includes("E"))) {
    const e = find(p.rows, "E");
    over += `<rect class="vm-exit" x="${x(e) + 1.5}" y="${y(e) + 1.5}" width="${U - 3}" height="${U - 3}"/>`;
  }
  return under + over;
}

export function answerHtml(p: Puzzle, choice: number): string {
  const { steps, total } = search(p, choice);
  const fewest = best(p);
  const vertices = `<span>${total} vertices</span>`;
  if (steps === fewest) return `<b class="vm-right">${steps} ${p.unit}, the fewest</b> ${vertices}`;
  const found = steps === null ? "No route found" : `${steps} ${p.unit}`;
  return `<b class="vm-wrong">${found}; the fewest is ${fewest} ${p.unit}</b> ${vertices}`;
}

const puzzleHtml = (p: Puzzle): string => {
  const shown = enough(p);
  const radios = p.choices
    .map((c, i) => `<label><input type="radio" name="${p.id}" value="${i}"${i === shown ? " checked" : ""} disabled> ${c.label}</label>`)
    .join("");
  const h = p.rows.length * U + 2;
  return `<div class="vm-puzzle" data-part="${p.id}-row"><p class="vm-text">${p.text}</p>
<div class="vm-row"><div><svg viewBox="0 0 ${W} ${h}" role="img" aria-label="The puzzle’s cells, each with its number of vertices when the search ended" data-part="${p.id}-svg">${gridSvg(p, shown)}</svg></div>
<div><fieldset><legend>Mark the cell and</legend>${radios}</fieldset>
<p class="vm-answer" aria-live="polite" data-part="${p.id}-answer">${answerHtml(p, shown)}</p></div></div></div>`;
};

export const render = (): string =>
  `${PUZZLES.map(puzzleHtml).join("\n")}
<p class="vm-legend"><i>3</i> number of vertices at this cell when the search ended</p>`;
