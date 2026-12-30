// Markup: a few sums per law, the spread of each a bar cut into the draw furthest out, the next nine and the rest.

import { COUNTS, LAWS, START, draws } from "./model.ts";

export const SEED = 4;
export const width = (share: number): string => `${(share * 100).toFixed(2)}%`;
export const percent = (share: number): string => (share < 0.0995 ? `${(share * 100).toFixed(1)}%` : `${Math.round(share * 100)}%`);

export function render(): string {
  const laws = draws(SEED, START).map((sums, l) => {
    const rows = sums.map(([one, nine], i) => `<div class="cl-row"><div class="cl-bar"><i class="cl-one" data-part="one-${l}-${i}" style="width:${width(one)}"></i><i class="cl-nine" data-part="nine-${l}-${i}" style="width:${width(nine)}"></i></div><b data-part="text-${l}-${i}">${percent(one)}</b></div>`).join("");
    return `<div class="cl-law"><p>${LAWS[l].name}</p>${rows}</div>`;
  }).join("");
  const buttons = COUNTS.map((n) => `<button type="button" data-count="${n}" aria-pressed="${n === START}" disabled>${n.toLocaleString("en-US")}</button>`).join("");
  return `<p class="cl-buttons" role="group" aria-label="Draws in each sum">${buttons}<span>draws in each sum; each press makes new draws</span></p>
${laws}
<p class="cl-key"><span><i class="cl-one"></i>the draw furthest from the average, with its share of the squared distances</span> <span><i class="cl-nine"></i>the next nine</span> <span><i class="cl-rest"></i>all the others</span></p>`;
}
