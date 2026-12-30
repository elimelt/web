// Two panels, one clock: every worker's buffer filling up with gradients, and
// the bytes that have gone in and out of its network port.

import { MOST, SECONDS, at, total, type Algo } from "./model.ts";

/** The clock runs to the slowest finish of all settings, so nothing rescales. */
export const END = total("ps", MOST);
export const TICK = 0.05;
export const FIRST = 5;
const NAMES: Record<Algo, string> = { ps: "Parameter server", ring: "Ring" };
const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
export const seconds = (t: number): string => `${(t * SECONDS).toFixed(2)} s`;

function doing(algo: Algo, n: number, t: number): string {
  if (t >= total(algo, n) - 1e-9) return "done";
  if (t >= total(algo, n) / 2) return algo === "ps" ? "sending the sum" : "passing the sums on";
  const { level } = at(algo, n, t);
  const summed = level[0].filter((_, c) => level.some((row) => row[c] > 0.999)).length;
  return `adding up, ${summed} of ${n} slices summed`;
}

export function panelHtml(algo: Algo, n: number, t: number): string {
  const now = at(algo, n, t);
  const rows = now.level
    .map((cells, w) => {
      const boxes = cells.map((x) => `<i><u${x > 0.999 ? ' class="tr-full"' : ""} style="height:${pct(x)}"></u></i>`).join("");
      const port = [now.got[w], now.sent[w]].map((x) => `<i style="width:${pct(x / (MOST - 1))}"></i>`).join("");
      return `<div class="tr-row"><span class="tr-who">${algo === "ps" && w === 0 ? "server" : w + 1}</span><span class="tr-cells">${boxes}</span><span class="tr-port">${port}</span></div>`;
    })
    .join("");
  // Room for six workers, so that a sixth doesn't move the text below.
  const spare = `<div class="tr-row tr-spare"><span class="tr-cells"><i></i></span></div>`.repeat(MOST - n);
  return `<p class="tr-head"><b>${NAMES[algo]}</b> <span>${doing(algo, n, t)}</span></p>
<div class="tr-row tr-cols" aria-hidden="true"><span></span><span>its slices</span><span>bytes in, out</span></div>${rows}${spare}`;
}

export function finishHtml(n: number): string {
  return (["ps", "ring"] as const)
    .map((a) => `<div class="tr-end"><span>${a === "ps" ? "server" : "ring"}, done after ${seconds(total(a, n))}</span><i style="width:${pct(total(a, n) / END)}"></i></div>`)
    .join("");
}

export const clockText = (t: number): string => `now: ${seconds(t)}`;

export function spoken(n: number, t: number): string {
  return `${seconds(t)}. Server: ${doing("ps", n, t)}. Ring: ${doing("ring", n, t)}.`;
}

export function render(): string {
  // Build-time state: the moment the ring has finished.
  const t = Number(total("ring", FIRST).toFixed(2));
  return `<div class="tr-set"><span class="tr-n"><button type="button" data-part="less" aria-label="one worker fewer" disabled>−</button><output data-part="n">${FIRST} workers</output><button type="button" data-part="more" aria-label="one worker more" disabled>+</button></span><span class="tr-clock" data-part="clock">${clockText(t)}</span></div>
<input class="tr-time" type="range" name="time" min="0" max="${END}" step="${TICK}" value="${t}" aria-label="Time since the gradients were ready" aria-valuetext="${spoken(FIRST, t)}" disabled>
<div class="tr-ends" data-part="ends">${finishHtml(FIRST)}</div>
<div class="tr-panels"><div data-part="ps">${panelHtml("ps", FIRST, t)}</div><div data-part="ring">${panelHtml("ring", FIRST, t)}</div></div>
<p class="tr-note">Each box is a slice of one worker's gradient. It fills as the other workers' parts are added, and is solid at the full sum. Orange bars show the bytes through each worker's port so far, in above out. Computed for 64 MiB per worker and 1 Gb/s ports.</p>`;
}
