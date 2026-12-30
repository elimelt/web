// Markup for the bank figure: shared memory as lines of 32 words, one column
// of the picture per bank, with the tile's first column marked.

import { BANKS, ROWS, WIDTHS, column, padding, passes } from "./model.ts";

const CW = 10;
const CH = 5;
const LINES = Math.max(...WIDTHS);

const cells = (words: number[]): string => words.map((w) => `M${(w % BANKS) * CW + 0.5} ${Math.floor(w / BANKS) * CH + 0.4}h${CW - 1}v${CH - 0.8}h${1 - CW}z`).join("");

export function pictureHtml(width: number): string {
  const n = passes(column(width));
  const lines = `<rect class="tb-mem" width="${BANKS * CW}" height="${((ROWS * width) / BANKS) * CH}"/>`;
  const rules = Array.from({ length: BANKS - 1 }, (_, i) => `M${(i + 1) * CW} 0V${width * CH}`).join("");
  return `<svg viewBox="0 0 ${BANKS * CW} ${LINES * CH}" preserveAspectRatio="none" role="img" aria-label="The column’s 32 floats lie in ${BANKS / n} of the 32 banks">${lines}<path class="tb-pad" d="${cells(padding(width))}"/><path class="tb-rules" d="${rules}"/><path class="tb-col" d="${cells(column(width))}"/></svg>`;
}

export function verdictHtml(width: number): string {
  const n = passes(column(width));
  const banks = BANKS / n;
  return `<b>${n} ${n === 1 ? "pass" : "passes"}</b> to read the column: ${banks === 1 ? "one bank holds all 32 floats" : n === 1 ? "every bank holds one float" : `${banks} banks hold ${n} floats each`}.`;
}

export function render(width = 32): string {
  const buttons = WIDTHS.map((w) => `<button type="button" name="width" value="${w}" aria-pressed="${w === width}" disabled>${w}</button>`).join("");
  return `<div class="tb-code"><code>float tile[32][<b data-part="width">${width}</b>];</code><span role="group" aria-label="Width of a tile row">${buttons}</span></div>
<p class="tb-axis"><span>bank 0</span><span>bank 31</span></p>
<div class="tb-picture" data-part="picture">${pictureHtml(width)}</div>
<p class="tb-verdict" data-part="verdict" aria-live="polite">${verdictHtml(width)}</p>
<p class="tb-key"><i class="tb-col"></i> the tile’s first column <span data-part="pad"${width === 32 ? " hidden" : ""}><i class="tb-pad"></i> padding</span></p>`;
}
