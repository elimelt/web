// One square per clock cycle. All four rows share one size: large with its
// sign, or small when a row is long, so that they can be seen together.

import { CIRCUITS, schedule, type Cell } from "./model.ts";

const SIGN: Record<Cell["op"], string> = { load: "↓", sub: "−", sub2: "=", half: "½", double: "2", "": "" };

const LONG = 60;

export function rowsHtml(x: number, y: number): string {
  const all = CIRCUITS.map((c) => ({ c, ops: schedule(c.id, x, y) }));
  const rows = all.map(({ c, ops }) => {
    const squares = ops.map((op) => `<i class="${op ? "cr-on" : ""}${op === "sub2" ? " cr-two" : ""}">${op === "sub2" ? "<b>−</b><b>−</b>" : SIGN[op]}</i>`).join("");
    return `<div class="cr-row"><span class="cr-name">${c.name}</span><span class="cr-count">${ops.length}<span class="cr-unit"> cycles</span></span><span class="cr-squares" aria-hidden="true">${squares}</span></div>`;
  }).join("");
  return `<div class="${all.some(({ ops }) => ops.length > LONG) ? "cr-small" : ""}">${rows}</div>`;
}

export function render(x: number, y: number): string {
  const field = (name: string, v: number) => `<label>${name} <input name="${name}" inputmode="numeric" maxlength="3" value="${v}" autocomplete="off" disabled></label>`;
  return `<div class="cr-ask">gcd of ${field("x", x)} and ${field("y", y)}<span class="cr-bad" data-part="bad" role="status"></span></div>
<div data-part="rows">${rowsHtml(x, y)}</div>
<p class="cr-key"><span><i class="cr-on">−</i>a or b changes: ↓ load, − subtract, ½ halve, 2 double</span> <span><i></i>they are only looked at</span></p>`;
}
