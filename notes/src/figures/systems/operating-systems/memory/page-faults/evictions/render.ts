// A still figure: the page uses on top, and below them a row for each
// replacement policy, with its faults and the page it evicted for each.

import { REFS, type State, fifo, lru, opt, play } from "./model.ts";

function policyHtml(name: string, s: State): string {
  const cells = s.marks.map((m) => (m.fault ? `<i class="ev-fault">${m.victim ?? ""}</i>` : `<i class="ev-hit"></i>`));
  return `<div class="ev-line" role="img" aria-label="${name}: ${s.faults} faults"><span>${name}</span><span class="ev-cells">${cells.join("")}</span><span class="ev-n"><b>${s.faults}</b> <small>faults</small></span></div>`;
}

export function render(): string {
  const uses = [...REFS].map((p) => `<i>${p}</i>`).join("");
  return `<div class="ev-line ev-refs" role="img" aria-label="Pages used: ${[...REFS].join(" ")}"><span>page used</span><span class="ev-cells">${uses}</span><span></span></div>
${policyHtml("FIFO", play(fifo))}
${policyHtml("LRU", play(lru))}
${policyHtml("best possible", play(opt()))}
<p class="ev-foot">An orange cell is a fault. Its letter is the page evicted for it; the first three faults fill empty frames.</p>`;
}
