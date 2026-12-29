// Two panels, one clock: every worker's buffer filling up with gradients, and
// the bytes that have gone in and out of its network port.

import { MOST, SECONDS, at, total, type Algo } from "./model.ts";

/** The clock runs to the slowest finish of all settings, so nothing rescales. */
export const END = total("ps", MOST);
export const TICK = 0.05;
export const FIRST = 5;
const NAMES: Record<Algo, string> = { ps: "One server", ring: "A ring" };
const pct = (x: number): string => `${(100 * x).toFixed(1)}%`;
export const seconds = (t: number): string => `${(t * SECONDS).toFixed(2)} s`;

function doing(algo: Algo, n: number, t: number): string {
  if (t >= total(algo, n) - 1e-9) return "done";
  const half = t < total(algo, n) / 2;
  if (algo === "ps") return half ? "server adds up" : "server sends the sum";
  return half ? "adding up" : "passing the sums on";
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
  return `<p class="tr-head"><b>${NAMES[algo]}</b> <span>${doing(algo, n, t)}</span></p>${rows}`;
}

export function finishHtml(n: number): string {
  return (["ps", "ring"] as const)
    .map((a) => `<div class="tr-end"><i style="width:${pct(total(a, n) / END)}"></i><span>${a === "ps" ? "server" : "ring"} ${seconds(total(a, n))}</span></div>`)
    .join("");
}

export const clockText = (t: number): string => seconds(t);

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
<p class="tr-note">Each box is a slice of one worker's gradient. It fills as other workers' slices are added, and turns solid at the full sum. Orange: bytes into the worker's port (upper line) and out of it. Computed for 64 MiB and 1 Gb/s ports.</p>`;
}
