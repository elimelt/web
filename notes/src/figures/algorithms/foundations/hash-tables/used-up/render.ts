import type { Round } from "./data.ts";

/** A decimal where rounding would say that nothing, or a whole half, is left. */
const pct = (x: number) => `${(x * 100).toFixed((x > 0 && x < 0.01) || (x > 0.495 && x < 0.5) ? 1 : 0)}%`;

export function render(rounds: Round[]): string {
  const row = (r: Round) =>
    `<li class="hu-row"><span class="hu-when">${r.rounds === 0 ? "at first" : `${r.rounds} ${r.rounds === 1 ? "round" : "rounds"}`}</span>` +
    `<span class="hu-bar" role="img" aria-label="50% keys, ${pct(r.marks)} marks, ${pct(r.blank)} blank"><i class="hu-keys" style="width:50%">${r.rounds ? "" : "keys<s>, 50%</s>"}</i>` +
    `<i class="hu-marks" style="width:${(r.marks * 100).toFixed(2)}%">${r.marks > 0.1 ? `<em>marks<s>, ${pct(r.marks)}</s></em>` : ""}</i><i class="hu-blank">${r.rounds ? "" : "blank<s>, 50%</s>"}</i></span>` +
    `<span class="hu-left">${pct(r.blank)}</span><b class="hu-miss">${r.miss < 10 ? r.miss.toFixed(1) : Math.round(r.miss)}</b></li>`;
  return `<ol class="hu-rows"><li class="hu-row hu-head"><span class="hu-when"></span><span class="hu-bar">What the slots hold</span><span class="hu-left">blank</span><span class="hu-miss">slots read per miss</span></li>${rounds.map(row).join("")}</ol>
<p class="hu-key">Each round replaces as many keys as the table has slots. Counted in a table of 2<sup>20</sup> slots.</p>`;
}
