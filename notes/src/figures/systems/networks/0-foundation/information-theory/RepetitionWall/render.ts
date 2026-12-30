import { BLOCKS, MESSAGE, REPEATS, SYMBOLS, limit, type Way } from "./model.ts";

const int = (x: number) => Math.round(x).toLocaleString("en-US");
/** Two digits of "1 in ...", so the reader compares sizes, not digits. */
const oneIn = (p: number) => {
  const x = 1 / p, d = 10 ** (Math.floor(Math.log10(x)) - 1);
  if (x < 1.01) return "nearly all";
  return `1 in ${x >= 1e6 ? `${(x / 1e6).toFixed(0)} million` : x < 10 ? x.toFixed(0) : int(Math.round(x / d) * d)}`;
};
const row = (label: string, w: Way) =>
  `<li><span class="tw-label">${label}</span><span class="tw-track"><span class="tw-bar" style="width:${((100 * w.rate) / SYMBOLS).toFixed(2)}%"></span><span class="tw-rate">${int(w.rate)}</span></span><span class="tw-wrong">${oneIn(w.damaged)}</span></li>`;

export function render(): string {
  const at = (100 * limit()) / SYMBOLS;
  return `<div class="tw-body">
<p class="tw-head"><span>Repeat every bit</span><span class="tw-wrong">damaged</span></p>
<ul>${REPEATS.map((w) => row(w.length === 1 ? "sent once" : `${w.length} times`, w)).join("")}</ul>
<p class="tw-head"><span>Protect a block</span></p>
<ul>${BLOCKS.map((w) => row(`${int(w.length)} bits`, w)).join("")}</ul>
<div class="tw-wall" aria-hidden="true"><span style="left:${at.toFixed(2)}%"></span></div>
</div>
<p class="tw-axis">Bars: data bits delivered each second. The <span class="tw-word">line</span> is Shannon's limit, ${int(limit())}. The right column is the share of ${int(MESSAGE)}-bit messages that arrive with an error.</p>`;
}
