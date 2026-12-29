// The loss of each medium against distance, both drawn so that equal steps down
// are equal shares of the power and equal steps right are equal multiples.

import { MEDIA, overtaken, type Key } from "./model.ts";

const [X0, X1] = [1, 1e7];
const DEEP = 180;
const W = 700;
const H = 360;
const x = (m: number): number => (W * Math.log10(m / X0)) / Math.log10(X1 / X0);
const y = (db: number): number => (H * db) / DEEP;
const n = (v: number): string => String(Math.round(v * 10) / 10);

const DRAWN: [Key, string][] = [["cat6a", "twisted pair"], ["coax", "coax"], ["multi", "multi-mode<br>fibre"], ["single", "single-mode<br>fibre"]];

function curve(loss: (d: number) => number): string {
  const pts: string[] = [];
  for (let i = 0; i <= 700; i++) {
    const m = X0 * (X1 / X0) ** (i / 700);
    const db = loss(m);
    if (db > DEEP) break;
    pts.push(`${n(x(m))} ${n(y(Math.max(0, db)))}`);
  }
  return `M${pts.join("L")}`;
}

const at = (px: number, py: number): string => `left:${n((100 * px) / W)}%;top:${n((100 * py) / H)}%`;

export function render(): string {
  const levels: [number, string][] = [[30, "a thousandth is left"], [60, "a millionth"], [90, "a billionth"], [120, "a trillionth"]];
  const grid = levels.map(([db]) => `<path class="ml-grid" d="M0 ${y(db)}H${W}"/>`).join("");
  const guided = DRAWN.map(([k]) => `<path class="ml-cable" d="${curve(MEDIA[k].loss)}"/>`).join("");
  const crosses = (["cat6a", "coax", "single"] as Key[]).map((k) => {
    const m = overtaken(k);
    return `<span class="ml-cross" style="${at(x(m), y(MEDIA[k].loss(m)))}"></span>`;
  }).join("");
  // Beside each curve, where a phone still has room for the words.
  const deep: Record<string, [number, string]> = { cat6a: [160, " ml-left"], coax: [140, ""], multi: [150, " ml-left"], single: [6, ""] };
  const names = DRAWN.map(([k, name]) => {
    const [db, side] = deep[k];
    const m = ((k === "single" ? 27 : db) / MEDIA[k].loss(1000)) * 1000;
    return `<span class="ml-name${side}" style="${at(x(m), y(db))}">${name}</span>`;
  }).join("");
  const ticks: [number, string][] = [[1, "1 m"], [100, "100 m"], [1e4, "10 km"], [1e6, "1,000 km"]];
  return `<div class="ml-plot" role="img" aria-label="Loss against distance from 1 metre to 10,000 kilometres. Radio starts at 40 decibels and grows by 20 for each tenfold distance. Every cable starts near zero and then falls away steeply: twisted pair overtakes radio at 220 metres, coax at 470 metres, single-mode fibre near 900 kilometres.">
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}${guided}<path class="ml-radio" d="${curve(MEDIA.radio.loss)}"/></svg>
${levels.map(([db, t]) => `<span class="ml-level" style="top:${n((100 * db) / DEEP)}%">${db} dB<span>, ${t}</span></span>`).join("")}${crosses}${names}<span class="ml-name ml-air" style="${at(x(6), y(MEDIA.radio.loss(6)) - 24)}">radio</span></div>
<div class="ml-axis" aria-hidden="true">${ticks.map(([m, t], i) => `<span style="left:${n((100 * x(m)) / W)}%"${i ? "" : ' class="ml-first"'}>${t}</span>`).join("")}</div>`;
}
