import { BLOCKS, REPEATS, SYMBOLS, limit, type Way } from "./model.ts";

const int = (x: number) => Math.round(x).toLocaleString("en-US");
/** One significant digit of "1 in ...", so the reader compares sizes, not digits. */
const oneIn = (p: number) => {
  const x = 1 / p, d = 10 ** (Math.floor(Math.log10(x)) - 1);
  return `1 in ${x >= 1e6 ? `${(x / 1e6).toFixed(0)} million` : int(Math.round(x / d) * d)}`;
};
const row = (label: string, w: Way, wrong: string) =>
  `<li><span class="tw-label">${label}</span><span class="tw-track"><span class="tw-bar" style="width:${(100 * w.rate) / SYMBOLS}%"></span><span class="tw-rate">${int(w.rate)}</span></span><span class="tw-wrong">${wrong}</span></li>`;

export function render(): string {
  const at = (100 * limit()) / SYMBOLS;
  return `<div class="tw-body">
<p class="tw-head"><span>Repeat every bit</span><span class="tw-wrong">bits wrong</span></p>
<ul>${REPEATS.map((w) => row(w.length === 1 ? "sent once" : `${w.length} times`, w, oneIn(w.fails))).join("")}</ul>
<p class="tw-head"><span>Protect a block</span><span class="tw-wrong">blocks lost</span></p>
<ul>${BLOCKS.map((w) => row(`of ${int(w.length)}`, w, `1 in ${(1 / w.fails / 1e6).toFixed(0)} million`)).join("")}</ul>
<div class="tw-wall" aria-hidden="true"><span style="left:${at.toFixed(2)}%"></span></div>
</div>
<p class="tw-axis">Bits delivered each second. The <span class="tw-word">line</span> is Shannon's limit, ${int(limit())}.</p>`;
}
