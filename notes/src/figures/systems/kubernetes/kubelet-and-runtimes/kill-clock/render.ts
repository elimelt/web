// Markup of the kill clock: the container's state, the state in the kubelet's last
// relist, and the delay of each exit, recorded ones above the axis, simulated ones below.

import { END, NOTICED, dots } from "./model.ts";

export const dotsHtml = (waits: number[]): string => dots(waits).map((d) => `<i style="left:${d.x.toFixed(2)}%;--level:${d.level}"></i>`).join("");

export const at = (ms: number): string => `${((ms / END) * 100).toFixed(2)}%`;

export function render(): string {
  const ticks = [0, 250, 500, 750, 1000].map((t) => `<span style="left:${at(t)}">${t === 1000 ? "1 s" : t === 0 ? "0" : `${t} ms`}</span>`).join("");
  return `<div class="kk-top">
<dl class="kk-state"><div><dt>Container</dt><dd data-part="real">running</dd></div><div><dt>State in the last relist</dt><dd data-part="seen">running</dd></div></dl>
<button type="button" class="kk-kill" data-part="kill" disabled>End the container</button>
</div>
<div class="kk-plot" role="img" aria-label="120 recorded exits. The kubelet detected them after 40 to 1034 ms, spread evenly.">
<div class="kk-recorded">${dotsHtml(NOTICED)}</div>
<div class="kk-axis"><b class="kk-now" data-part="now" hidden></b></div>
<div class="kk-yours" data-part="yours"></div>
<div class="kk-ticks">${ticks}</div>
</div>
<p class="kk-key">Time from exit to detection. Above the axis: 120 recorded exits on a real node. Below it: simulated exits.</p>
<div class="kk-foot"><span data-part="say" aria-live="polite">The recorded exits were detected after 521 ms at the median.</span><label><input type="checkbox" name="looks" disabled> show the time to the next relist</label></div>`;
}
