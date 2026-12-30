// Markup for the freeze figure: three strips on one time axis and one scale.
// Paths live in a stretched viewBox, every word in HTML placed by percent.

import { FIRST, FREEZE, FROM, LAST, LOADS, START, TO, aftermath, schedule, waitsAt } from "./model.ts";

const W = 780;
const TOP = 150;
export const runs = LOADS.map((load) => ({ load, arrivals: schedule(load) }));
const times = Array.from({ length: W + 1 }, (_, i) => FROM + (i * (TO - FROM)) / W);
const calm = runs.map((r) => waitsAt(r.arrivals, times));

const x = (t: number): string => (((t - FROM) / (TO - FROM)) * W).toFixed(1).replace(/\.0$/, "");
const y = (ms: number): string => (TOP - ms).toFixed(1).replace(/\.0$/, "");
export const left = (t: number): string => `${(((t - FROM) / (TO - FROM)) * 100).toFixed(2)}%`;
export const seconds = (ms: number): string => `${(ms / 1000).toFixed(2)} s`;

const area = (ts: number[], top: number[], bottom?: number[]): string => {
  const up = ts.map((t, i) => `${x(t)} ${y(top[i])}`).join("L");
  const down = bottom
    ? ts.map((t, i) => `${x(t)} ${y(bottom[i])}`).reverse().join("L")
    : `${x(ts.at(-1)!)} ${TOP}L${x(ts[0])} ${TOP}`;
  return `M${up}L${down}Z`;
};

const calmPaths = calm.map((c) => area(times, c));

export interface Strip {
  extra: string;
  line: string;
  back: number;
  late: number;
}

export function strip(i: number, at: number): Strip {
  const { arrivals, load } = runs[i];
  const { ms, late } = aftermath(arrivals, at);
  const ts = [at, ...times.filter((t) => t > at && t < at + ms), at + ms];
  const normal = waitsAt(arrivals, ts);
  const frozen = waitsAt(arrivals, ts, at);
  frozen[frozen.length - 1] = normal[normal.length - 1];
  return {
    extra: area(ts, frozen, normal),
    line: `M${x(at)} ${y(FREEZE)}L${x(at + FREEZE / (1 - load))} ${TOP}`,
    back: ms,
    late,
  };
}

export const spoken = (at: number): string => {
  const parts = runs.map((r, i) => {
    const s = strip(i, at);
    return `${r.load * 100}% busy: ${seconds(s.back)}, ${s.late} late`;
  });
  return `Freeze at ${((at - FROM) / 1000).toFixed(2)} s. ${parts.join("; ")}`;
};

export function render(): string {
  const strips = runs
    .map((r, i) => {
      const s = strip(i, START);
      return `<div class="lf-strip" data-strip="${i}">
<svg viewBox="0 0 ${W} ${TOP}" preserveAspectRatio="none" aria-hidden="true"><path class="lf-grid" d="M0 ${TOP - 100}H${W}"/><path class="lf-calm" d="${calmPaths[i]}"/><path class="lf-extra" d="${s.extra}"/><path class="lf-line" d="${s.line}"/><path class="lf-base" d="M0 ${TOP}H${W}"/></svg>
<span class="lf-load">${r.load * 100}% busy</span><span class="lf-tick">100 ms</span>
<span class="lf-back" style="left:${left(START + s.back)}"><b>${seconds(s.back)}</b><span>${s.late} late</span></span></div>`;
    })
    .join("\n");
  const ticks = [0, 1, 2, 3].map((s) => `<span style="left:${left(FROM + s * 1000)}">${s} s</span>`).join("");
  return `<div class="lf-plot" data-part="plot">
<div class="lf-freeze" data-part="freeze" style="left:${left(START)}" role="slider" aria-label="Moment of the freeze" aria-valuemin="${(FIRST - FROM) / 1000}" aria-valuemax="${(LAST - FROM) / 1000}" aria-valuenow="${(START - FROM) / 1000}" aria-valuetext="${spoken(START)}"><span>100 ms freeze</span></div>
${strips}
<div class="lf-axis" aria-hidden="true">${ticks}</div></div>
<p class="lf-caption">Waiting time of a request, by the moment it arrives. <span style="white-space:nowrap"><i class="lf-calm"></i> without</span> the freeze <span style="white-space:nowrap"><i class="lf-extra"></i> added</span> by it. Every request needs 1 ms. The arrival times are those of three recorded runs; the waits are computed from them.</p>`;
}
