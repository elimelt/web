import { LINES, PRINTED, marks, verdict, type Mark } from "./model.ts";

const MARK: Record<Mark, string> = {
  right: '<i class="pg-yes" role="img" aria-label="printed in this order">✓</i>',
  moved: '<i class="pg-moved" role="img" aria-label="printed elsewhere">↕</i>',
  never: '<i class="pg-no" role="img" aria-label="never printed">×</i>',
};

/** Eight rows, so the box is as tall empty as full. */
const rows = (lines: string[], how?: Mark[]): string => LINES.map((_, i) => `<li>${lines[i] ? `<code>${lines[i]}</code>${how ? MARK[how[i]] : ""}` : ""}</li>`).join("");

export function chips(guess: string[]): string {
  return LINES.map((l) => {
    const n = guess.indexOf(l);
    return `<button type="button" data-line="${l}" aria-pressed="${n >= 0}"${n >= 0 ? ` aria-label="${l}, line ${n + 1} of your guess"` : ""} disabled><code>${l}</code><b>${n >= 0 ? n + 1 : ""}</b></button>`;
  }).join("");
}

export function boxes(guess: string[], ran: boolean): string {
  return `<div><h4>You</h4><ol>${rows(guess, ran ? marks(guess) : undefined)}</ol></div><div><h4>Java</h4><ol>${rows(ran ? PRINTED : [])}</ol></div>`;
}

export const says = (guess: string[], ran: boolean): string => (ran ? verdict(guess) : "");

export function render(): string {
  return `<div class="pg-chips" data-part="chips" role="group" aria-label="Lines that might be printed">${chips([])}</div>
<div class="pg-boxes" data-part="boxes">${boxes([], false)}</div>
<div class="pg-foot"><button type="button" data-run disabled>Run the program</button><p data-part="says" aria-live="polite"></p></div>`;
}
