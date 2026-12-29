// Two recorded steps as bars of one scale: what a process did with its time.

import data from "./data.json" with { type: "json" };

const PARTS = ["forward", "backward", "waiting"] as const;
const total = (d: Record<string, number>) => PARTS.reduce((s, p) => s + d[p], 0);
const LONGEST = Math.max(...Object.values(data).map(total));

export function render(): string {
  return Object.entries(data)
    .map(([name, d]) => {
      const pieces = PARTS.map((p) => `<span class="rs-${p}" style="width:${((d[p] / LONGEST) * 100).toFixed(2)}%">${p}<b>${Math.round(d[p])}</b></span>`).join("");
      return `<p class="rs-name"><strong>${name}</strong> ${Math.round(total(d))} ms</p><div class="rs-bar">${pieces}</div>`;
    })
    .join("");
}
