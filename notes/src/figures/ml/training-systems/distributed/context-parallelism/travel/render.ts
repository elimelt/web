// Markup: for each way of splitting, the four tensors of a layer as grids of
// pieces, those that travel to GPU B in the colour of the GPU they come from.

import { ME, N, QUERY_HEADS, SHARING, headsOf, pieces, received, type Scheme, type Tensor } from "./model.ts";

const GPUS = ["A", "B", "C", "D"];
const TENSORS: Tensor[] = ["Q", "K", "V", "out"];
const WORDS: Record<Tensor, string> = { Q: "Q", K: "K", V: "V", out: "output" };
const GAP = 3;
/** The width at which nothing is shared; the scale stays the same when less is drawn. */
const WIDTH = 4 * QUERY_HEADS + 3 * GAP;
const H = 5;

const TITLES: Record<Scheme, string> = {
  keys: "Send the keys and values",
  heads: "Regroup by heads",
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
        cells += `<rect class="${kind}" x="${x + h + 0.08}" y="${r * H + 0.12}" width="0.84" height="${H - 0.5}"/>`;
      }),
    );
    x += heads + GAP;
  }
  const rows = GPUS.map((g) => `<span>${g}</span>`).join("");
  return `<div class="ct-draw"><div class="ct-heads">${labels}</div><div class="ct-rows">${rows}</div><svg viewBox="0 0 ${WIDTH} ${N * H}" aria-hidden="true">${cells}</svg></div>`;
}

export function schemeHtml(scheme: Scheme, sharing: number): string {
  return `<p class="ct-title"><b>${TITLES[scheme]}</b> <span>B receives <b>${received(scheme, sharing)}</b> pieces</span></p>${drawing(scheme, sharing)}`;
}

export function render(): string {
  const options = SHARING.map((s, i) => `<label><input type="radio" name="sharing" value="${s}"${i ? "" : " checked"} disabled> ${s}</label>`).join("");
  return `<fieldset class="ct-sharing"><legend>Query heads per key head</legend>${options}</fieldset>
<div data-part="keys">${schemeHtml("keys", 1)}</div>
<div data-part="heads">${schemeHtml("heads", 1)}</div>
<p class="ct-key"><span class="ct-swatch ct-own"></span> B's own <span class="ct-swatch ct-A"></span><span class="ct-swatch ct-C"></span><span class="ct-swatch ct-D"></span> received from A, C, D <span class="ct-swatch ct-none"></span> never on B</p>`;
}
