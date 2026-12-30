// Markup for the two long components, drawn in opposite directions; the gap
// between their ends is the vector.

import { after, pieces, type Vec } from "./model.ts";

const STEPS = [0, 1, 3, 38];
const FULL = 50;

const num = (v: number): string => (Math.abs(v) < 0.005 ? "0" : String(Number(v.toFixed(Math.abs(v) >= 10 ? 1 : 2)))).replace("-", "\u2212");
const pair = ([x, y]: Vec): string => (Math.hypot(x, y) < 0.005 ? "nearly 0" : `(${num(x)}, ${num(y)})`);

function arrow(cls: string, from: number, to: number, words: string): string {
  const left = (Math.min(from, to) / FULL) * 100, width = (Math.abs(to - from) / FULL) * 100;
  const kind = width < 3 ? " tp-dot" : to < from ? " tp-back" : "";
  return `<div class="tp-line"><span class="tp-track"><i class="${cls}${kind}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></i></span><span class="tp-value">${words}</span></div>`;
}

export function render(): string {
  return STEPS.map((k) => {
    const [a, b] = pieces(k), sum = after(k);
    return `<div class="tp-row"><p>${k === 0 ? "start" : `step ${k}`}</p><div>${arrow("tp-long", 0, a[0], pair(a))}${arrow("tp-short", a[0], a[0] + b[0], pair(b))}${arrow("tp-sum", 0, sum[0], `<b>${pair(sum)}</b>`)}</div></div>`;
  }).join("") + `<div class="tp-row tp-axis" aria-hidden="true"><p></p><div><div class="tp-line"><span class="tp-track">${[0, 25, 50].map((v) => `<b style="left:${(v / FULL) * 100}%">${v}</b>`).join("")}</span></div></div></div>
<p class="tp-key"><span><i class="tp-long"></i>component × 0.9 per step</span><span><i class="tp-short"></i>component × 0.5 per step</span><span><i class="tp-sum"></i>their sum</span></p>
<p class="tp-key">Only the horizontal coordinates are drawn. The vertical ones never exceed 1.</p>`;
}
