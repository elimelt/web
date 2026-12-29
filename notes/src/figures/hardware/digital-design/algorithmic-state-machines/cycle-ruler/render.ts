// One square per clock cycle, the same size for every input.

import { CIRCUITS, schedule, type Cell } from "./model.ts";

const SIGN: Record<Cell["op"], string> = { load: "↓", sub: "−", sub2: "=", half: "½", double: "2", "": "" };

export function rowsHtml(x: number, y: number): string {
  return CIRCUITS.map((c) => {
    const ops = schedule(c.id, x, y);
    const squares = ops.map((op) => `<i class="${op ? "cr-on" : ""}${op === "sub2" ? " cr-two" : ""}">${op === "sub2" ? "<b>−</b><b>−</b>" : SIGN[op]}</i>`).join("");
    return `<div class="cr-row"><span class="cr-name">${c.name}</span><span class="cr-count">${ops.length}<span class="cr-unit"> cycles</span></span><span class="cr-squares" aria-hidden="true">${squares}</span></div>`;
  }).join("");
}

export function render(x: number, y: number): string {
  const field = (name: string, v: number) => `<label>${name} <input name="${name}" inputmode="numeric" maxlength="3" value="${v}" autocomplete="off" disabled></label>`;
  return `<div class="cr-ask">gcd of ${field("x", x)} and ${field("y", y)}<span class="cr-bad" data-part="bad" role="status"></span></div>
<div data-part="rows">${rowsHtml(x, y)}</div>
<p class="cr-key"><i class="cr-on">−</i> <span>a or b changes: ↓ load, − subtract, ½ halve, 2 double</span> <i></i> <span>they are only looked at</span></p>`;
}
