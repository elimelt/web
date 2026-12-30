import { count } from "#lib/format.ts";
import { LENGTHS, LOADS, ROWS, SEED, START, exact, simulate, type Run, type State } from "./model.ts";

export const ROW = 17;
export const TOP = 16;
const LEFT = 27;
const WALK = 190;
const BARS = 238;
const BAR = 108;
const TOPSHARE = 0.56;
const f = (v: number): string => String(Math.round(v * 10) / 10);
/** Middle of the row for n jobs; 0 is at the bottom. */
export const rowY = (n: number): number => TOP + (ROWS - 1 - Math.min(n, ROWS - 1) + 0.5) * ROW;
const percent = (v: number): string => `${(v * 100).toFixed(1)}%`;

export function plot(s: State, run: Run): string {
  const ideal = exact(s.load, s.servers);
  // The end of the run, as many steps as fit; it stops where the last arrival came.
  const from = run.tail[0].t;
  const x = (t: number): number => LEFT + ((t - from) / (run.end - from)) * WALK;
  const lineY = rowY(s.line) - ROW / 2;
  let d = `M${f(x(from))} ${f(rowY(run.tail[0].n))}`;
  const marks: string[] = [];
  run.tail.slice(1).forEach((p, k) => {
    d += `H${f(x(p.t))}V${f(rowY(p.n))}`;
    const was = run.tail[k].n;
    if (was === s.line && p.n === s.line + 1) marks.push(`<path class="ql-up" d="M${f(x(p.t))} ${lineY - 5}l4 8h-8z"/>`);
    if (was === s.line + 1 && p.n === s.line) marks.push(`<path class="ql-down" d="M${f(x(p.t))} ${lineY + 5}l4 -8h-8z"/>`);
  });
  const bars = run.share
    .map((v, n) => {
      const y = rowY(n);
      const at = f(BARS + (Math.min(ideal.share[n], TOPSHARE) / TOPSHARE) * BAR);
      const kind = n === 0 ? "ql-idle" : n <= s.servers ? "ql-now" : "ql-line";
      return `<rect class="${kind}" x="${BARS}" y="${f(y - 5.5)}" width="${f((Math.min(v, TOPSHARE) / TOPSHARE) * BAR)}" height="11"/><path class="ql-ideal" d="M${at} ${f(y - 7.5)}v15"/>`;
    })
    .join("");
  return `${bars}<path class="ql-walk" d="${d}"/><path class="ql-cut" d="M${LEFT} ${lineY}H${BARS + BAR}"/>${marks.join("")}`;
}

export function readout(s: State, run: Run): string {
  return `Between ${s.line} and ${s.line + 1}: up <b>${count(run.up[s.line])}</b> times <i class="ql-k-up">▲</i>, down <b>${count(run.down[s.line])}</b> <i class="ql-k-down">▼</i>. The run spent ${percent(run.share[s.line])} of its time with ${s.line} present and ${percent(run.share[s.line + 1])} with ${s.line + 1}. On average <b>${run.mean.toFixed(1)}</b> were present; the formula says ${exact(s.load, s.servers).mean.toFixed(1)}.`;
}

export const loadText = (s: State): string => `${Math.round(s.load * 100)}%`;
export const go = (s: State): Run => simulate(s.load, s.servers, s.length, SEED);
export const cutPlace = (s: State): string => `translate(0 ${rowY(s.line) - ROW / 2})`;

export function render(): string {
  const s = START;
  const run = go(s);
  const height = TOP + ROWS * ROW + 4;
  const names = Array.from({ length: ROWS }, (_, n) => `<text x="${LEFT - 5}" y="${rowY(n) + 4}" text-anchor="end">${n === ROWS - 1 ? `${n}+` : n}</text>`).join("");
  return `<div class="ql-set">
<label>Load of each server <output name="load-out">${loadText(s)}</output><input type="range" name="load" min="0" max="${LOADS.length - 1}" value="${LOADS.indexOf(s.load)}" aria-valuetext="${loadText(s)}" disabled></label>
<label>Arrivals <output name="length-out">${count(s.length)}</output><input type="range" name="length" min="0" max="${LENGTHS.length - 1}" value="0" aria-valuetext="${count(s.length)}" disabled></label>
<fieldset><legend>Servers</legend><label><input type="radio" name="servers" value="1" checked disabled> 1</label><label><input type="radio" name="servers" value="4" disabled> 4</label></fieldset></div>
<svg viewBox="0 0 360 ${height}" data-part="svg" role="group" aria-label="Number of jobs present over time, and the share of time each number lasted">
<text x="${LEFT}" y="10">jobs present, end of the run</text><text x="${BARS}" y="10">share of time</text>${names}
<g data-part="plot">${plot(s, run)}</g>
<g data-part="cut" class="ql-handle" role="slider" tabindex="0" aria-label="Height between two numbers of jobs" aria-valuemin="0" aria-valuemax="${ROWS - 3}" aria-valuenow="${s.line}" aria-valuetext="between ${s.line} and ${s.line + 1}" transform="${cutPlace(s)}"><rect class="ql-hit" x="${LEFT}" y="-11" width="${BARS + BAR - LEFT + 14}" height="22"/><circle class="ql-knob" cx="${BARS + BAR + 5}" r="5"/></g></svg>
<p class="ql-read" data-part="read" aria-live="polite">${readout(s, run)}</p>
<p class="ql-key"><i class="ql-idle"></i>empty <i class="ql-now"></i>all in service <i class="ql-line"></i>some in line <i class="ql-ideal"></i>formula <span>The bars are from this one simulated run, and 13+ takes in every higher number.</span></p>`;
}
