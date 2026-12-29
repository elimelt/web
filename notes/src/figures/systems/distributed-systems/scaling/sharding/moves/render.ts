// The first 40 hash values with the server each belongs to before and after,
// and below them how many of the trace's keys are copied.

import { count } from "#lib/format.ts";
import { KEYS, MOST, SHOWN, copied, least, server } from "./model.ts";

export function cellsHtml(n: number, m: number): string {
  return Array.from({ length: SHOWN }, (_, h) => {
    const a = h % n;
    const b = h % m;
    return `<span class="sm-cell${a === b ? "" : " sm-copied"}"><i>${h}</i><b>${server(a)}</b><b>${server(b)}</b></span>`;
  }).join("");
}

export function barHtml(n: number, m: number): string {
  const c = copied(n, m);
  const l = least(n, m);
  const pct = (x: number) => ((x / KEYS) * 100).toFixed(2);
  const words =
    n === m
      ? "Nothing changes."
      : `<b>${count(c)}</b> of the trace's ${count(KEYS)} keys are copied, <b>${Math.round((c / KEYS) * 100)}%</b>. An even spread needs ${Math.round((l / KEYS) * 100)}%.`;
  return `<div class="sm-bar" role="img" aria-label="${pct(c)}% of the keys copied, ${pct(l)}% needed"><i style="width:${pct(c)}%"></i><em style="left:${pct(l)}%"></em></div><p class="sm-words">${words}</p>`;
}

const stepper = (name: string, label: string, value: number): string =>
  `<span class="sm-step"><span id="sm-${name}">${label}</span><button type="button" data-step="${name},-1" aria-label="${label}: one fewer server" disabled>−</button><output data-part="${name}" aria-labelledby="sm-${name}">${value}</output><button type="button" data-step="${name},1" aria-label="${label}: one more server" disabled>+</button></span>`;

export const LIMITS = { from: [1, MOST], to: [1, MOST] };

export function render(): string {
  return `<div class="sm-steps">${stepper("from", "servers before", 4)}${stepper("to", "servers after", 5)}</div>
<div class="sm-cells" data-part="cells" role="img" aria-label="Hash values 0 to 39, the server each has before and after, coloured where the two differ">${cellsHtml(4, 5)}</div>
<p class="sm-key"><span><i>12</i> hash value</span><span><b>A</b> above: its server before</span><span><b>B</b> below: its server after</span><span class="sm-swatch">copied</span></p>
<div data-part="bar" aria-live="polite">${barHtml(4, 5)}</div>`;
}
