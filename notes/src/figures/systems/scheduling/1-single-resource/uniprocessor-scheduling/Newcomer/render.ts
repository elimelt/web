// A lane for each task, a mark for each turn it ran, and its longest wait since C came.

import { JOINS, LATEST, NOW, TASKS, TURNS, UNIT, run } from "./model.ts";

const FRACTIONS = ["", "⅙", "⅓", "½", "⅔", "⅚"];
export const dueLabel = (first: number): string => {
  const whole = Math.floor(first / UNIT);
  const rest = FRACTIONS[first % UNIT];
  return whole ? `${whole}${rest}` : rest || "0";
};
/** C due at once: the opening state. */
export const OPENING = UNIT / 3;

export function lanesHtml(first: number): string {
  const { ran, gap } = run(first);
  return TASKS.map((t, i) => {
    let marks = "";
    for (let k = 0; k < TURNS; k++) {
      if (ran[k] !== i) continue;
      let n = 1;
      while (ran[k + n] === i) n++;
      marks += `<i class="sn-ran" style="left:${((k / TURNS) * 100).toFixed(2)}%;width:${((n / TURNS) * 100).toFixed(2)}%"></i>`;
      k += n - 1;
    }
    const { from, length } = gap[i];
    const wait = length > 8 ? `<i class="sn-wait" style="left:${((from / TURNS) * 100).toFixed(2)}%;width:${((length / TURNS) * 100).toFixed(2)}%">waits ${length} turns</i>` : "";
    return `<div class="sn-lane"><span><b>${t.name}</b> ${t.tickets} ticket${t.tickets > 1 ? "s" : ""}</span><div class="sn-track" role="img" aria-label="${t.name}: longest wait after C arrives, ${length} turns">${marks}${wait}</div></div>`;
  }).join("");
}

export function readHtml(first: number): string {
  const { gap } = run(first);
  return `C’s first turn is due at ${dueLabel(first)}. Longest wait after C arrives: A ${gap[0].length} turns, B ${gap[1].length}, C ${gap[2].length}.`;
}

export function render(): string {
  return `<div class="sn-lanes"><span class="sn-key">running</span><div data-part="lanes">${lanesHtml(OPENING)}</div><div class="sn-join" style="--at:${JOINS / TURNS}"><span>C arrives, virtual time ${NOW}</span></div></div>
<label class="sn-due"><span>C due at</span><small>0</small><input type="range" name="first" min="0" max="${LATEST}" value="${OPENING}" aria-label="When C’s first turn is due" disabled><small>${LATEST / UNIT}</small></label>
<p data-part="read" aria-live="polite">${readHtml(OPENING)}</p>`;
}
