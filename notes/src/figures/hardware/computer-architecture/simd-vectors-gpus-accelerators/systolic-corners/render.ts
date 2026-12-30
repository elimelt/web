// Still drawing: a 3 x 3 array in three cycles, once with one product and once
// with three directly behind one another, and beside each a bar per cycle for
// the cells at work. The number in a cell is the step k it is at.

import { busy, work } from "./model.ts";

const [M, N, K] = [3, 3, 4];
const MOMENTS = [1, 4, 6];
const C = 26;
const BAR = 15;
const UNIT = 9;
const LEN = 16;

function grid(t: number, products: number): string {
  const cells: string[] = [];
  for (let i = 0; i < M; i++)
    for (let j = 0; j < N; j++) {
      const w = work(i, j, t, K, products);
      const [x, y] = [j * C, i * C];
      cells.push(`<rect class="${w ? `sc-q${w.q}` : "sc-idle"}" x="${x + 1.5}" y="${y + 1.5}" width="${C - 3}" height="${C - 3}" rx="2.5"/>`);
      if (w) cells.push(`<text x="${x + C / 2}" y="${y + C / 2 + 4.5}" text-anchor="middle">${w.k}</text>`);
    }
  return `<div class="sc-grid"><svg viewBox="0 0 ${N * C} ${M * C}" aria-hidden="true">${cells.join("")}</svg><span>cycle ${t}</span></div>`;
}

function bars(products: number): string {
  const top = M * N * UNIT;
  const out: string[] = [`<path class="sc-full" d="M0 2.5H${LEN * BAR}"/>`];
  busy(M, N, K, products).forEach((by, t) => {
    let y = top + 2.5;
    by.forEach((n, q) => {
      if (!n) return;
      y -= n * UNIT;
      out.push(`<rect class="sc-q${q}" x="${t * BAR + 1}" y="${y}" width="${BAR - 2}" height="${n * UNIT}"/>`);
    });
  });
  for (let t = 0; t < LEN; t++) out.push(`<text class="sc-tick${MOMENTS.includes(t) ? " sc-here" : ""}" x="${t * BAR + BAR / 2}" y="${top + 16}" text-anchor="middle">${t}</text>`);
  return `<svg class="sc-bars" viewBox="0 0 ${LEN * BAR} ${top + 20}" aria-hidden="true">${out.join("")}</svg>`;
}

function row(products: number, name: string): string {
  const by = busy(M, N, K, products);
  const work = by.flat().reduce((a, b) => a + b, 0);
  const all = M * N * by.length;
  return `<div class="sc-row" role="img" aria-label="${name}: ${by.map((x) => x.reduce((a, b) => a + b, 0)).join(", ")} of 9 cells at work in cycles 0 to ${by.length - 1}">
<p class="sc-name"><b>${name}</b> ${by.length} cycles, cells busy ${Math.round((100 * work) / all)}%</p>
<div class="sc-body"><div class="sc-grids">${MOMENTS.map((t) => grid(t, products)).join("")}</div>
<div class="sc-strip"><p>cells at work in each cycle, of 9</p>${bars(products)}</div></div></div>`;
}

export const render = (): string => row(1, "One product") + row(3, "Three, back to back");
