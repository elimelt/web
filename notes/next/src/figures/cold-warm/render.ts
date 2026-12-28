// Markup for the cold and cached timing: two bars of tokens to compute, and
// the milliseconds they took, filled in when the reader runs it.

import { CACHED, TOKENS } from "./model.ts";

const row = (name: string, computed: number, part: string): string => {
  const reused = TOKENS - computed;
  return `<div class="cw-row"><span class="cw-name">${name}</span><span class="cw-bar"><i class="cw-reused" style="flex:${reused}"></i><i class="cw-computed" style="flex:${computed}"></i></span><span class="cw-count">${computed} to run</span><output class="cw-ms" name="${part}">– ms</output></div>`;
};

export function render(): string {
  return `${row("nothing cached", TOKENS, "cold")}
${row(`${CACHED} cached`, TOKENS - CACHED, "cached")}
<p class="cw-foot"><button type="button" name="run" disabled>Time it on this device</button> <span data-part="note" aria-live="polite">A ${TOKENS}-token prompt, to the first new token.</span></p>`;
}
