// One row for each reading: a dot for each of twenty walks at the share it gives, and a line at the share that
// parallel tempering gives. The row whose dots scatter least is on top.

import { SPREAD, type Reading } from "./spread.ts";

const percent = (share: number): string => `${(100 * share).toFixed(1)}%`;
/** Every letter once: of the two readings recorded for k, the larger. */
export const ROWS: Reading[] = [...new Map([...SPREAD].sort((a, b) => a.share - b.share).map((r) => [r.letter, r])).values()].sort((a, b) => b.worth - a.worth);

const row = ({ letter, read, share, worth, walks }: Reading): string =>
  `<tr><th scope="row"><i>${letter}</i> as <i>${read}</i></th><td class="cp-track"><div role="img" aria-label="The runs give between ${Math.round(100 * Math.min(...walks))}% and ${Math.round(100 * Math.max(...walks))}%. Parallel tempering gives ${Math.round(100 * share)}%."><s style="left:${percent(share)}"></s>${walks.map((w) => `<u style="left:${percent(w)}"></u>`).join("")}</div></td><td>${worth}</td></tr>`;

export function render(): string {
  return `<table><thead><tr><th scope="col">Reading</th><th scope="col" class="cp-scale"><div><span>0%</span><span>share of steps</span><span>100%</span></div></th><th scope="col">ESS</th></tr></thead><tbody>${ROWS.map(row).join("")}</tbody></table>
<p class="cp-under">Each dot is one of twenty runs, over 800,000 steps. The line is the share from parallel tempering. ESS is the effective sample size, the number of independent draws whose shares would scatter as much.</p>`;
}
