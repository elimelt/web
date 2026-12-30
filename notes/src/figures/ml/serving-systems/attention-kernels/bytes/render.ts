// Markup of the reading figure: one bar per batch size, in GB read per token.

import { BATCHES, reads } from "./model.ts";

const WIDEST = reads(BATCHES[0], false).total;

export function rowsHtml(once: boolean): string {
  return BATCHES.map((n) => {
    const r = reads(n, once);
    const bar = (["weights", "shared", "own"] as const).map((k) => `<i class="ab-${k}" style="width:${((100 * r[k]) / WIDEST).toFixed(2)}%"></i>`).join("");
    return `<li><span class="ab-n">${n}</span><span class="ab-bar">${bar}<b>${(r.total / 1e9).toFixed(2)} GB</b></span></li>`;
  }).join("");
}

export const render = (): string => `<p class="ab-head"><span>Requests in the batch</span> <span>Read from memory for each token written</span></p>
<ol class="ab-rows" data-part="rows">${rowsHtml(false)}</ol>
<div class="ab-foot"><span class="ab-key"><span><i class="ab-weights"></i> model weights</span> <span><i class="ab-shared"></i> K,V of the shared prompt</span> <span><i class="ab-own"></i> K,V of the request’s own text</span></span>
<label><input type="checkbox" name="once" disabled> read the shared prompt once</label></div>`;
