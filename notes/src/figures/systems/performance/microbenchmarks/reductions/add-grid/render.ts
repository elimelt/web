// Four drawings of the same 32 additions on one time axis. A column is a
// cycle, a row is one running sum, a square is one element.

import { ELEMENTS, SHAPES, cycles, fold, schedule } from "./model.ts";

/** A cell of the drawing, and the square inside it. */
const CW = 20;
const RH = 12;
const SW = 16;
const SH = 9;
/** Space between two registers, in rows. */
const APART = 0.45;

function drawing(s: (typeof SHAPES)[number]): string {
  const adds = schedule(s, ELEMENTS);
  const long = cycles(adds);
  const folds = fold(s);
  const y = (sum: number, lane: number) => sum * (s.lanes + (s.lanes > 1 ? APART : 0)) + lane;
  const height = y(s.sums - 1, s.lanes - 1) + 1;
  const square = (cls: string, x: number, top: number) => `<rect class="${cls}" x="${x * CW + (CW - SW) / 2}" y="${(top * RH + (RH - SH) / 2).toFixed(1)}" width="${SW}" height="${SH}"/>`;
  let chains = "";
  let squares = "";
  for (let sum = 0; sum < s.sums; sum++) {
    const mine = adds.filter((a) => a.sum === sum);
    for (let lane = 0; lane < s.lanes; lane++) {
      const mid = ((y(sum, lane) + 0.5) * RH).toFixed(1);
      chains += `M${(mine[0].cycle + 0.5) * CW} ${mid}H${(folds.length ? long : long - 0.5) * CW}`;
      for (const a of mine) squares += square("ag-add", a.cycle, y(sum, lane));
    }
  }
  folds.forEach((left, step) => {
    for (let i = 0; i < left; i++) squares += square("ag-fold", long + step, height / 2 - left / 2 + i);
  });
  const wide = long + folds.length;
  const say = `<p><b>${s.name}</b> <span>${long} cycles${folds.length ? `, then ${folds.length} to join` : ""}</span></p>`;
  const svg = `<svg viewBox="0 0 ${wide * CW} ${(height * RH).toFixed(1)}" preserveAspectRatio="none" style="width:${((100 * wide) / ELEMENTS).toFixed(3)}%;height:calc(${height.toFixed(2)} * var(--row))" aria-hidden="true"><path fill="none" d="${chains}"/>${squares}</svg>`;
  return `<li${wide === ELEMENTS ? ' class="ag-full"' : ""}>${svg}${say}</li>`;
}

export function render(): string {
  const ticks = [0, 8, 16, 24, 32].map((c) => `<span style="left:${(100 * c) / ELEMENTS}%">${c}</span>`).join("");
  return `<ol>${SHAPES.map(drawing).join("\n")}</ol>
<div class="ag-axis" aria-hidden="true">${ticks}<b>cycles</b></div>
<p class="ag-key"><span><i class="ag-add"></i> an element is added to a running sum</span> <span><i class="ag-fold"></i> two running sums are joined</span> <span class="ag-note">This schedule is computed; no run was recorded.</span></p>`;
}
