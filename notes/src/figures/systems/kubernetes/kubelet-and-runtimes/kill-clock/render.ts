// Markup of the kill clock: what is true, what the kubelet believes, and how
// long each exit took to be noticed, recorded ones above the axis, the reader's below.

import { END, NOTICED, dots } from "./model.ts";

export const dotsHtml = (waits: number[]): string => dots(waits).map((d) => `<i style="left:${d.x.toFixed(2)}%;--level:${d.level}"></i>`).join("");

export const at = (ms: number): string => `${((ms / END) * 100).toFixed(2)}%`;

export function render(): string {
  const ticks = [0, 250, 500, 750, 1000].map((t) => `<span style="left:${at(t)}">${t === 1000 ? "1 s" : t === 0 ? "0" : `${t} ms`}</span>`).join("");
  return `<div class="kk-top">
<dl class="kk-state"><div><dt>The container is</dt><dd data-part="real">running</dd></div><div><dt>The kubelet believes it is</dt><dd data-part="seen">running</dd></div></dl>
<button type="button" class="kk-kill" data-part="kill" disabled>Kill it</button>
</div>
<div class="kk-plot" role="img" aria-label="120 recorded exits. The kubelet noticed them after 40 to 1034 ms, spread evenly.">
<div class="kk-recorded">${dotsHtml(NOTICED)}</div>
<div class="kk-axis"><b class="kk-now" data-part="now" hidden></b></div>
<div class="kk-yours" data-part="yours"></div>
<div class="kk-ticks">${ticks}</div>
</div>
<p class="kk-key">Time until the kubelet noticed. Above the line, 120 containers on a real node that exited on their own. Below it, yours.</p>
<div class="kk-foot"><span data-part="say" aria-live="polite">The recorded exits waited 521 ms at the median.</span><label><input type="checkbox" name="looks" disabled> show the time to its next look</label></div>`;
}
