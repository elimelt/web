// Two small plots of ceiling against price, each over a line at the best answer.

import { POWER_BEST, jobsBest, jobsCeiling, lowest, powerCeiling } from "./model.ts";

const W = 330;
const H = 210;
const BOX = { left: 30, right: 322, top: 30, bottom: 172 };

interface Plot {
  title: string;
  f: (price: number) => number;
  from: number;
  to: number;
  most: number;
  best: number;
  ticks: number[];
  heights: number[];
  low: string;
  bestText: string;
}

function plot(p: Plot): string {
  const x = (v: number) => +(BOX.left + ((v - p.from) / (p.to - p.from)) * (BOX.right - BOX.left)).toFixed(1);
  const y = (v: number) => +(BOX.bottom - (v / p.most) * (BOX.bottom - BOX.top)).toFixed(1);
  const n = 120;
  const line = Array.from({ length: n + 1 }, (_, k) => p.from + ((p.to - p.from) * k) / n);
  const at = lowest(p.f, p.from, p.to);
  line.push(at.price);
  const path = line
    .sort((a, b) => a - b)
    .map((v, k) => `${k ? "L" : "M"}${x(v)} ${y(p.f(v))}`)
    .join("");
  const gap = y(p.best) - y(at.value) > 4;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${p.title}: ${p.low}; ${p.bestText}">
<text class="tc-title" x="0" y="14">${p.title}</text>
<path class="tc-axis" fill="none" stroke="#777" d="M${BOX.left} ${BOX.bottom}H${BOX.right}"/>
${p.ticks.map((t) => `<text class="tc-tick" x="${x(t)}" y="${BOX.bottom + 16}" text-anchor="middle">${t}</text>`).join("")}
${p.heights.map((t) => `<text class="tc-tick" x="${BOX.left - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("")}
<text class="tc-tick" x="${(BOX.left + BOX.right) / 2}" y="${BOX.bottom + 33}" text-anchor="middle">price</text>
<path class="tc-best" fill="none" stroke="#222" d="M${BOX.left} ${y(p.best)}H${BOX.right}"/>
<text class="tc-text" x="${BOX.right}" y="${y(p.best) + 17}" text-anchor="end">${p.bestText}</text>
${gap ? `<path class="tc-gap" fill="none" stroke="#cbe" d="M${x(at.price)} ${y(at.value) + 5}V${y(p.best) - 2}"/>` : ""}
<path class="tc-curve" fill="none" stroke="#7d52c4" d="${path}"/>
<circle class="tc-low" cx="${x(at.price)}" cy="${y(at.value)}" r="4.5"/>
${gap ? `<text class="tc-text" x="${x(at.price) - 9}" y="${y(at.value) + 21}" text-anchor="end">${p.low}</text>` : `<text class="tc-text" x="${x(at.price) + 8}" y="${y(at.value) - 24}" text-anchor="middle">${p.low}</text>`}
</svg>`;
}

export const render = (): string =>
  plot({ title: "Power, which can be divided", f: powerCeiling, from: 0.5, to: 2, most: 2.4, best: POWER_BEST, ticks: [0.5, 1, 1.5, 2], heights: [0, 1, 2], low: "lowest ceiling 1.612", bestText: "best division 1.612" }) +
  plot({ title: "Two jobs, whole or not at all", f: jobsCeiling, from: 3, to: 13, most: 14, best: jobsBest(), ticks: [4, 6, 8, 10, 12], heights: [0, 5, 10], low: "lowest ceiling 8.33", bestText: "best choice 5" });
