// Three pairs of recorded steps as bars of one scale: what a process did with
// its time under each schedule.

import data from "./data.json" with { type: "json" };

const PARTS = ["forward", "backward", "waiting"] as const;
const LABEL = { forward: "forward passes", backward: "backward passes", waiting: "waiting" };
const total = (d: Record<string, number>) => PARTS.reduce((s, p) => s + d[p], 0);
const LONGEST = Math.max(...Object.values(data).flatMap((pair) => Object.values(pair).map(total)));

function row(name: string, d: Record<string, number>): string {
  const pieces = PARTS.map((p) => `<span class="rs-${p}" style="width:${((d[p] / LONGEST) * 100).toFixed(2)}%">${Math.round(d[p])}</span>`).join("");
  const label = `${name}: ${Math.round(total(d))} ms, ${PARTS.map((p) => `${LABEL[p]} ${Math.round(d[p])}`).join(", ")}`;
  return `<div class="rs-row" role="img" aria-label="${label}"><span class="rs-name">${name}</span><div class="rs-bar">${pieces}<b>${Math.round(total(d))}</b></div></div>`;
}

export function render(): string {
  const key = PARTS.map((p) => `<span><i class="rs-${p}"></i>${LABEL[p]}</span>`).join("");
  const pairs = Object.entries(data).map(([m, pair]) => `<p class="rs-head">${m} microbatches</p>${Object.entries(pair).map(([name, d]) => row(name, d)).join("")}`);
  return `<p class="rs-key">${key}</p>${pairs.join("")}`;
}
