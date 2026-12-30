// Markup for the loop: the same body twice, ended by the jump that each starting
// size leads to, under a line at the farthest a two-byte jump can reach.

import { hex } from "../disasm.ts";
import { FEWEST, MOST, REACH, long, short, type Ending } from "./model.ts";

export const START = 124;
/** Bytes across the whole width: the longest body, its jump and a little air. */
const WIDTH = MOST + 6 + 2;
const pct = (n: number): string => `${((n / WIDTH) * 100).toFixed(3)}%`;

function bar(body: number, e: Ending, name: string, note: string): string {
  const over = e.back > REACH;
  return `<div class="lj-row"><p><b>${name}</b> ${note}</p>
<div class="lj-track" role="img" aria-label="${body} bytes of loop, then a jump of ${e.size} bytes, ${e.back} back to the start"><span class="lj-body" style="width:${pct(body)}"></span><span class="lj-jump" style="width:${pct(e.size)}"></span></div>
<p class="lj-sum"><span>${body} + ${e.size} = <b>${e.back}</b> bytes back, ${over ? "out of a short jump's reach" : "within a short jump's reach"}</span> <code>${e.code.map(hex).join(" ")}</code></p></div>`;
}

export function barsHtml(body: number): string {
  const a = long(body), b = short(body);
  return bar(body, a, "Starting from 64 bytes per instruction (Linux):", `the jump takes <b>${a.size} bytes</b>.`) + bar(body, b, "Starting from 0 bytes per instruction:", `the jump takes <b>${b.size} bytes</b>.`);
}

export function render(): string {
  return `<div class="lj-bars" style="--reach:${pct(REACH)}"><p class="lj-reach">128 bytes</p><div data-part="bars" aria-live="polite">${barsHtml(START)}</div></div>
<label class="lj-set"><span>Bytes in the loop before the jump</span> <input type="range" name="body" min="${FEWEST}" max="${MOST}" value="${START}" disabled> <output data-part="value">${START}</output></label>`;
}
