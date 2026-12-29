// One lane per server: how far its hybrid time is ahead of true time. The grey
// line is the server's own clock. Between lines of the log a hybrid clock
// stands still, so it falls back towards its own clock until the next message.

import { API, SPAN, STORE, lead, run } from "./model.ts";

const W = 360;
const LANE = 74;
const LEFT = 34;
const RIGHT = 6;
const MAX = 30;
const f = (n: number) => Number(n.toFixed(1)).toString();
const x = (t: number) => LEFT + (t / SPAN) * (W - LEFT - RIGHT);

export function drawing(error: number): string {
  const lines = run(error);
  const lanes = ["api", "resize", "store"].map((name, s) => {
    const y = (ms: number) => 20 + s * LANE + (LANE - 26) / 2 - (ms / MAX) * ((LANE - 26) / 2);
    const own = [API, error, STORE][s];
    const mine = lines.filter((l) => l.server === s);
    let d = `M${f(x(0))} ${f(y(own))}`;
    let [t, at] = [0, own];
    for (const l of mine) {
      const fallen = Math.max(own, at - (l.t - t));
      if (fallen === own && at > own) d += `L${f(x(t + at - own))} ${f(y(own))}`;
      d += `L${f(x(l.t))} ${f(y(fallen))}V${f(y(lead(l)))}`;
      [t, at] = [l.t, lead(l)];
    }
    const end = Math.max(own, at - (SPAN - t));
    if (end === own && at > own) d += `L${f(x(t + at - own))} ${f(y(own))}`;
    d += `L${f(x(SPAN))} ${f(y(end))}`;
    return `<path class="fc-zero" d="M${LEFT} ${f(y(0))}H${W - RIGHT}"/><text class="fc-tick" x="${LEFT - 6}" y="${f(y(MAX) + 4)}" text-anchor="end">+${MAX}</text><text class="fc-tick" x="${LEFT - 6}" y="${f(y(0) + 4)}" text-anchor="end">0</text><text class="fc-tick" x="${LEFT - 6}" y="${f(y(-MAX) + 4)}" text-anchor="end">−${MAX}</text>
<path class="fc-own" d="M${LEFT} ${f(y(own))}H${W - RIGHT}"/><path class="fc-hybrid" d="${d}"/>${mine.map((l) => `<circle class="fc-dot" cx="${f(x(l.t))}" cy="${f(y(lead(l)))}" r="2.2"/>`).join("")}<text class="fc-name" x="${LEFT}" y="${f(y(MAX) - 8)}">${name}</text>`;
  });
  const h = 20 + 3 * LANE;
  return `<svg viewBox="0 0 ${W} ${h}" aria-hidden="true">${lanes.join("")}<text class="fc-tick" x="${W - RIGHT}" y="${h - 4}" text-anchor="end">${SPAN} ms of true time</text></svg>`;
}

export const words = (e: number): string => (e === 0 ? "right" : `${Math.abs(e)} ms ${e < 0 ? "slow" : "fast"}`);

export const START = 20;

export const render = (): string => `<p class="fc-key">Ahead of true time, in ms: <i class="fc-k-own"></i> the server’s own clock <i class="fc-k-hybrid"></i> its hybrid clock</p>
<div data-part="drawing">${drawing(START)}</div>
<label class="fc-slide"><span>The clock of resize is <output data-part="words">${words(START)}</output></span><input type="range" name="error" min="-30" max="30" step="1" value="${START}" disabled></label>`;
