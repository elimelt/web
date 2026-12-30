// Markup: a few sums per law, each a bar cut into the largest part, the next nine and the rest.

import { LAWS, draws } from "./model.ts";

export const SEED = 1;
export const width = (share: number): string => `${(share * 100).toFixed(2)}%`;
export const percent = (share: number): string => (share < 0.0995 ? `${(share * 100).toFixed(1)}%` : `${Math.round(share * 100)}%`);

export function render(): string {
  const laws = draws(SEED).map((sums, l) => {
    const rows = sums.map(([one, nine], i) => `<div class="cl-row"><div class="cl-bar"><i class="cl-one" data-part="one-${l}-${i}" style="width:${width(one)}"></i><i class="cl-nine" data-part="nine-${l}-${i}" style="width:${width(nine)}"></i></div><b data-part="text-${l}-${i}">${percent(one)}</b></div>`).join("");
    return `<div class="cl-law"><p>${LAWS[l].name}</p>${rows}</div>`;
  }).join("");
  return `<p class="cl-key"><span><i class="cl-one"></i>the largest part, with its share</span> <span><i class="cl-nine"></i>the next nine</span> <span><i class="cl-rest"></i>the other 990</span></p>
${laws}
<p class="cl-buttons"><button type="button" name="again" disabled>Draw twelve new sums</button></p>`;
}
