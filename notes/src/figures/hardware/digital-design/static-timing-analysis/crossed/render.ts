import { FLOOR, X, circuit, ruler } from "../late/render.ts";
import { FALSE_ROUTE, MOST, START, TO, outcome } from "./model.ts";

export function drawing(sLate: number, dropS: boolean): string {
  const { edges, t, via, says } = outcome(sLate, dropS);
  const right = says > 6;
  return (
    circuit(TO, edges, { only: via, first: via[0] === "a" ? 1 : 0 }) +
    `<svg class="sl-axis" viewBox="0 0 520 152" role="img" aria-label="y moves ${t} ns after a. The report says it has settled by ${says}.">` +
    ruler("a changes") +
    `<path class="sl-late" d="M${X(says)} ${FLOOR}V12"/><text class="sl-late" x="${X(says) + (right ? -6 : 6)}" y="20" text-anchor="${right ? "end" : "start"}">report: settled by ${says}</text>` +
    `<circle class="sl-now" cx="${X(t)}" cy="${FLOOR - 7}" r="4.5"/><text class="sl-time" x="${X(t) - 10}" y="${FLOOR - 4}" text-anchor="end">y</text></svg>`
  );
}

export const lateness = (sLate: number): string => (sLate ? `${sLate} ns after a` : "together with a");

export function readout(sLate: number, dropS: boolean): string {
  const { t, via, says } = outcome(sLate, dropS);
  const how = via.join(" ") === FALSE_ROUTE ? "by the crossed-out route from a" : dropS ? "by a route from s, now crossed out" : "by the route from s";
  return `y moved at ${t}, ${how}. ${t > says ? `<b>The report promised ${says}.</b>` : `The report says ${says}, and it holds.`}`;
}

export function render(): string {
  return `<div data-part="drawing">${drawing(START, false)}</div>
<div class="sc-controls"><label class="sc-slider"><span>s changes <output name="lateness">${lateness(START)}</output></span><input type="range" name="late" min="0" max="${MOST}" step="0.5" value="${START}" aria-valuetext="${lateness(START)}" disabled></label>
<label class="sc-drop"><input type="checkbox" name="drop" disabled> cross out the routes from s too</label></div>
<p class="sl-readout" data-part="readout" aria-live="polite">${readout(START, false)}</p>`;
}
