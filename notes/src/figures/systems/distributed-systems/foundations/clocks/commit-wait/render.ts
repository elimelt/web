import { EPS, pair } from "./model.ts";

const PX = 15;
const x = (ms: number) => 134 + ms * PX;
const f = (n: number) => Number(n.toFixed(1)).toString();

function reading(y: number, [a, b]: [number, number], now: number, name: string): string {
  return `<path class="cw-bar" d="M${f(x(a))} ${y}H${f(x(b))}"/><path class="cw-end" d="M${f(x(a))} ${y - 5}v10"/><circle class="cw-stamp" cx="${f(x(b))}" cy="${y}" r="5"/><path class="cw-now" d="M${f(x(now))} ${y - 9}v18"/><text class="cw-name" x="${f(x(b) + 9)}" y="${y + 4}">${name}</text>`;
}

export function drawing(wait: number): string {
  const p = pair(wait);
  return `<svg viewBox="0 0 360 172" aria-hidden="true">
<path class="cw-guide" d="M${x(p.s1)} 30V146"/>
<text class="cw-row" x="6" y="16">first transaction, on the fastest clock</text>
${reading(34, p.first, 0, `stamp ${p.s1}`)}
${wait ? `<path class="cw-wait" d="M${x(0)} 58H${f(x(wait))}"/>` : ""}<text class="cw-note" x="${x(0) - 8}" y="62" text-anchor="end">${wait ? `done after ${wait} ms` : "done at once"}</text>
<text class="cw-row" x="6" y="92">second, on the slowest clock</text>
${reading(112, p.second, wait, `stamp ${f(p.s2)}`)}
<path class="cw-axis" d="M8 146H352"/>${[-8, -4, 0, 4, 8, 12].map((t) => `<path class="cw-axis" d="M${x(t)} 146v4"/><text class="cw-tick" x="${x(t)}" y="163" text-anchor="middle">${t < 0 ? `−${-t}` : t}${t === 12 ? " ms" : ""}</text>`).join("")}
</svg>`;
}

export function say(wait: number): string {
  const { s1, s2 } = pair(wait);
  if (s2 < s1) return `The second transaction began after the first was done, but its stamp is ${s1 - s2} ms earlier.`;
  return s2 === s1 ? "The second transaction began after the first was done, and their stamps are equal." : "The second transaction has the later stamp.";
}

/** Just more than twice the bound, so the stamps are in the right order. */
export const START = 9;

export const render = (): string => `<p class="cw-key"><span><i class="cw-k-now"></i>the true time</span> <span><i class="cw-k-bar"></i>TrueTime’s interval</span> <span><i class="cw-k-stamp"></i>timestamp</span></p>
<div data-part="drawing">${drawing(START)}</div>
<label class="cw-slide"><span>The first transaction waits <output data-part="length">${START} ms</output></span><input type="range" name="wait" min="0" max="${EPS * 2 + 3}" step="1" value="${START}" disabled></label>
<p class="cw-say" data-part="say" aria-live="polite">${say(START)}</p>`;
