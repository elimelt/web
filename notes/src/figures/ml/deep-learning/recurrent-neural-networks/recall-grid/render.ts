// Markup of the grid: a button per setting, to mark before the results show.

import { BIASES, DISTANCES, gate, learned, left, percent, score, type Runs } from "./model.ts";

const dots = (k: number, of: number): string => `<span class="rg-dots" aria-hidden="true">${"●".repeat(k)}${"○".repeat(of - k)}</span>`;

export function cells(runs: Runs, marked: Set<string>, shown: boolean, live: boolean): string {
  const head = `<div class="rg-head">keeps per step</div>${DISTANCES.map((n) => `<div class="rg-head">${n} back</div>`).join("")}`;
  const rows = BIASES.map((b) => {
    const row = DISTANCES.map((n) => {
      const id = `${b}-${n}`, r = runs[b][n], on = marked.has(id);
      const says = `Bias ${b}, ${n} letters back: ${percent(left(b, n))} left.${shown ? ` ${r.learned} of ${r.seeds} runs learned it.` : ""}`;
      return `<button type="button" value="${id}" class="rg-cell${shown ? (learned(r) ? " rg-yes" : " rg-no") : ""}" aria-pressed="${on}" aria-label="${says}"${live ? "" : " disabled"}><b>${percent(left(b, n))}</b>${shown ? dots(r.learned, r.seeds) : on ? `<span class="rg-guess">learns</span>` : ""}</button>`;
    }).join("");
    return `<div class="rg-side">bias ${b}<b>${gate(b).toFixed(gate(b) > 0.99 ? 3 : 2)}</b></div>${row}`;
  }).join("");
  return head + rows;
}

/** The line above the grid: what to do, or once the results show, how to read them. */
export const ask = (shown: boolean): string => (shown ? "A filled dot is a run that learned it, an open one a run that didn’t." : "Press the squares that you think it learns.");

export const verdict = (runs: Runs, marked: Set<string>): string => (marked.size ? `You called ${score(runs, marked)} of ${BIASES.length * DISTANCES.length}.` : "");

export function render(runs: Runs): string {
  const none = new Set<string>();
  return `<p class="rg-ask" data-part="ask">${ask(true)}</p>
<div class="rg-grid" data-part="grid">${cells(runs, none, true, false)}</div>
<p class="rg-foot"><button type="button" name="show" hidden disabled>Show what happened</button> <span data-part="note" aria-live="polite">${verdict(runs, none)}</span></p>`;
}
