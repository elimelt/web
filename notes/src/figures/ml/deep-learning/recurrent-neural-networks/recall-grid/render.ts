// Markup of the grid: a square per starting bias and distance, with the share
// of the first letter that the gate leaves before training and the runs that learned.

import { BIASES, DISTANCES, gate, learned, left, percent, type Runs } from "./model.ts";

const dots = (k: number, of: number): string => `<span class="rg-dots">${"●".repeat(k)}${"○".repeat(of - k)}</span>`;

export function cells(runs: Runs): string {
  const head = `<div class="rg-head">gate at start</div>${DISTANCES.map((n) => `<div class="rg-head">${n} steps</div>`).join("")}`;
  const rows = BIASES.map((b) => {
    const row = DISTANCES.map((n) => {
      const r = runs[b][n];
      const says = `Bias ${b}, ${n} steps: ${percent(left(b, n))} left before training. ${r.learned} of ${r.seeds} runs learned.`;
      return `<div class="rg-cell ${learned(r) ? "rg-yes" : "rg-no"}" role="img" aria-label="${says}"><b>${percent(left(b, n))}</b>${dots(r.learned, r.seeds)}</div>`;
    }).join("");
    return `<div class="rg-side">bias ${b}<b>${gate(b).toFixed(gate(b) > 0.99 ? 3 : 2)}</b></div>${row}`;
  }).join("");
  return head + rows;
}

export const KEY = "Percentage: share of the first letter left before training. ● run that learned, ○ run that didn’t.";

export const render = (runs: Runs): string => `<p class="rg-key">${KEY}</p>
<div class="rg-grid">${cells(runs)}</div>`;
