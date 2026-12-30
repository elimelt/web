// Markup: for each way of splitting, the four tensors of a layer as grids of
// pieces, those that travel to GPU B in the colour of the GPU they come from.

import { ME, N, QUERY_HEADS, SHARING, headsOf, pieces, received, type Scheme, type Tensor } from "./model.ts";

const GPUS = ["A", "B", "C", "D"];
const TENSORS: Tensor[] = ["Q", "K", "V", "out"];
const WORDS: Record<Tensor, string> = { Q: "Q", K: "K", V: "V", out: "output" };
/** Between the four groups of heads, one group for each GPU. */
const GROUP_GAP = 0.6;
/** Every tensor keeps the room it needs when nothing is shared. */
const SLOT = QUERY_HEADS + (N - 1) * GROUP_GAP;
const GAP = 3;
const WIDTH = 4 * SLOT + 3 * GAP;
const H = 5;

const TITLES: Record<Scheme, string> = {
  keys: "Ring or all-gather: B receives keys and values",
  heads: "Ulysses: B receives all tokens for its heads",
};

function drawing(scheme: Scheme, sharing: number): string {
  let x = 0;
  let labels = "";
  let cells = "";
  for (const t of TENSORS) {
    const heads = headsOf(t, sharing);
    labels += `<span style="left:${((x / WIDTH) * 100).toFixed(2)}%">${WORDS[t]}</span>`;
    pieces(scheme, t, sharing).forEach((row, r) =>
      row.forEach((from, h) => {
        const kind = from < 0 ? "ct-none" : from === ME ? "ct-own" : `ct-got ct-${GPUS[from]}`;
        const group = Math.floor((h * N) / heads);
        cells += `<rect class="${kind}" x="${+(x + h + group * GROUP_GAP).toFixed(2)}" y="${r * H}" width="0.88" height="${H - 0.6}"/>`;
      }),
    );
    x += SLOT + GAP;
  }
  const rows = GPUS.map((g) => `<span>${g}</span>`).join("");
  return `<div class="ct-draw"><div class="ct-heads">${labels}</div><div class="ct-rows">${rows}</div><svg viewBox="0 0 ${WIDTH} ${N * H}" aria-hidden="true">${cells}</svg></div>`;
}

export function schemeHtml(scheme: Scheme, sharing: number): string {
  return `<p class="ct-title"><b>${TITLES[scheme]}</b> <span class="ct-count">B receives <b>${received(scheme, sharing)}</b> pieces</span></p>${drawing(scheme, sharing)}`;
}

export function render(): string {
  const options = SHARING.map((s, i) => `<label><input type="radio" name="sharing" value="${s}"${i ? "" : " checked"} disabled> ${s}</label>`).join("");
  return `<fieldset class="ct-sharing"><legend>Query heads per key head</legend>${options}</fieldset>
<p class="ct-axis">each row: one GPU's tokens; each column: one head</p>
<div data-part="keys">${schemeHtml("keys", 1)}</div>
<div data-part="heads">${schemeHtml("heads", 1)}</div>
<p class="ct-key"><span><i class="ct-swatch ct-A"></i><i class="ct-swatch ct-C"></i><i class="ct-swatch ct-D"></i> received from A, C, D</span> <span><i class="ct-swatch ct-own"></i> held or computed by B</span> <span><i class="ct-swatch ct-none"></i> never on B</span></p>`;
}
