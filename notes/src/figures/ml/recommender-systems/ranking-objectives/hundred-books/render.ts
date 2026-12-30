// One hundred random books as the untouched half of a BPR pair, by how hard
// each pushes. Recorded from a trained model (bpr_pushes.py).

import { esc } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

/** How many of the largest pushes it takes to reach half of the total. */
export function half(push: number[]): number {
  const total = push.reduce((a, b) => a + b, 0);
  let sum = 0;
  return push.findIndex((p) => (sum += p) >= total / 2) + 1;
}

/** "Mockingjay (The Hunger Games, #3)" without its series. */
export const short = (title: string): string => title.replace(/ \([^()]*#[^()]*\)$/, "");

export function render(): string {
  const { push, titles, later } = data;
  const n = half(push);
  const bars = push.map((p, k) => `<i class="${k < n ? "hb-half" : ""}${later.includes(k) ? " hb-read" : ""}" style="left:${k}%;height:${(100 * p).toFixed(2)}%"></i>`).join("");
  const list = titles
    .slice(0, 6)
    .map((t, k) => `<li${later.includes(k) ? ' class="hb-read"' : ""}>${esc(short(t))}${later.includes(k) ? " <b>rated by this reader</b>" : ""}</li>`)
    .join("");
  const lines = [0.5, 1].map((v) => `<span class="hb-line" style="bottom:${100 * v}%"><em>${v === 1 ? "gradient 1" : v}</em></span>`).join("");
  return `<div class="hb-plot"><div class="hb-lines" aria-hidden="true">${lines}</div><div class="hb-bars" role="img" aria-label="The gradients of 100 pairs, largest first. The first ${n} make up half of the total.">${bars}</div><div class="hb-top"><p>Largest gradients</p><ol>${list}</ol></div></div>
<div class="hb-foot"><span class="hb-n" style="width:${n}%"><b>${n}</b></span><span class="hb-rest">of the ${push.length} pairs make up half of the total gradient</span></div>`;
}
