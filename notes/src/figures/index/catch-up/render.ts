import { count } from "#lib/format.ts";
import { FREEZE, HIGH, LOW, START, late, recovery } from "./model.ts";

/** The drawing runs from 100 ms before the freeze to 2.1 s after it. */
const FROM = -100;
const TO = 2100;
const x = (ms: number): string => `${(((ms - FROM) / (TO - FROM)) * 100).toFixed(2)}%`;
export const seconds = (load: number): string => `${(recovery(load) / 1000).toFixed(2)} s`;
export const lateText = (load: number): string => `${count(late(load))}`;
/** Where the slider stood at first is marked once it has moved. */
export const moved = (load: number): boolean => load !== START;
export const shape = (load: number): string => `M0 0L${recovery(load).toFixed(1)} ${FREEZE}H0z`;
/** The part of it that arrives while the server is frozen. */
export const frozen = (load: number): string => `M0 0L${FREEZE} ${100 - load}V${FREEZE}H0z`;
export const width = (load: number): string => `${((recovery(load) / (TO - FROM)) * 100).toFixed(2)}%`;
export const spoken = (load: number): string => `${load}% busy: ${seconds(load)}, ${lateText(load)} requests late`;

export function render(): string {
  const ticks = `<i class="cu-freeze" style="left:${x(0)}"><span>frozen</span></i>` + [1, 2].map((s) => `<i style="left:${x(s * 1000)}"><span>${s} s</span></i>`).join("") + `<i class="cu-first" data-part="first" style="left:${x(recovery(START))}" hidden><span>${(recovery(START) / 1000).toFixed(1)} s at ${START}%</span></i>`;
  return `<label class="cu-load"><span>Busy <b data-part="load">${START}%</b> of the time</span>
<input type="range" name="slider" min="${LOW}" max="${HIGH}" value="${START}" aria-valuetext="${spoken(START)}" disabled></label>
<div class="cu-plot">
${ticks}
<svg viewBox="${FROM} 0 ${TO - FROM} ${FREEZE}" preserveAspectRatio="none" aria-hidden="true"><path class="cu-wait" data-part="wait" d="${shape(START)}"/><path class="cu-frozen" data-part="frozen" d="${frozen(START)}"/></svg>
<div class="cu-back" data-part="back" style="left:${x(0)};width:${width(START)}"></div>
</div>
<p class="cu-result"><b data-part="time">${seconds(START)}</b> until requests are on time again, after <span data-part="late">${lateText(START)}</span> late ones</p>
<p class="cu-caption">The height is how long a request that arrives then has to wait, 0.1&nbsp;s at most. Calculated for requests of 1&nbsp;ms each, arriving at even intervals.</p>`;
}
