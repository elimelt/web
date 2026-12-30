import { BASE } from "../sim.ts";
import stored from "./data.json" with { type: "json" };
import { COSTS, LENGTHS, LOADS, SHOWN, capacity, useful, wait, type Data, type Outcome } from "./model.ts";

export const data = stored as Data;
export interface State {
  /** Index into LENGTHS. */
  at: number;
  cost: number;
}
export const START: State = { at: LENGTHS.length - 1, cost: 1 };
export const ACROSS = 50;
const DOWN = SHOWN / ACROSS;
const n = (v: number): string => v.toLocaleString("en-US");

export function places(s: State): string {
  const cut = LENGTHS[s.at];
  const good = useful(s.cost);
  let on = "";
  let late = "";
  let off = "";
  for (let i = 0; i < SHOWN; i++) {
    const [x, y] = [(i % ACROSS) + 0.5, Math.floor(i / ACROSS) + 0.5];
    const dot = `M${x - 0.36} ${y}a.36 .36 0 1 0 .72 0a.36 .36 0 1 0 -.72 0z`;
    if (i >= cut) off += dot;
    else if (i < good) on += dot;
    else late += dot;
  }
  return `<path class="al-off" d="${off}"/><path class="al-on" d="${on}"/><path class="al-late" d="${late}"/>`;
}

export const room = (s: State): string => (LENGTHS[s.at] === 0 ? "no queue" : `a queue of ${n(LENGTHS[s.at])}`);

export function last(s: State): string {
  const cut = LENGTHS[s.at];
  if (cut === 0) return "A request that can't start at once is refused.";
  const ms = Math.round(wait(cut, s.cost) * 1000);
  return `At ${n(capacity(s.cost))} requests per second, the last in the queue waits about ${n(ms)} ms. Callers give up after ${BASE.patience * 1000} ms.`;
}

const bar = (kind: string, v: number): string => (v > 0 ? `<i class="al-${kind}" style="width:${((v / LOADS[1]) * 100).toFixed(2)}%"></i>` : "");

const outcome = (load: number, o: Outcome): string => `<div class="al-row"><p>${n(load)} callers per second</p>
<div class="al-bar">${bar("on", o.inTime)}${bar("late", o.late)}${bar("no", o.refused)}</div>
<p class="al-said"><b>${n(o.inTime)}</b> per second answered in time, ${n(Math.max(0, o.late))} too late, ${n(o.refused)} refused</p></div>`;

export const outcomes = (s: State): string => LOADS.map((load, i) => outcome(load, data[COSTS.indexOf(s.cost)][i][s.at])).join("");

export function render(): string {
  const s = START;
  return `<svg class="al-line" viewBox="0 0 ${ACROSS} ${DOWN}" role="img" aria-label="A queue with room for 1,000 callers, first at the top left" data-part="line">${places(s)}</svg>
<p class="al-key"><span class="al-k-on">mean wait up to 100 ms</span> <span class="al-k-late">mean wait over 100 ms</span></p>
<div class="al-controls"><label><span>Allow <output name="room">${room(s)}</output></span>
<input type="range" name="cut" min="0" max="${LENGTHS.length - 1}" step="1" value="${s.at}" aria-valuetext="${room(s)}" disabled></label>
<button type="button" name="cost" aria-pressed="false" disabled>Each request takes 10 times the work</button></div>
<p class="al-last" data-part="last">${last(s)}</p>
<div class="al-out" data-part="out" aria-live="polite">${outcomes(s)}</div>`;
}
