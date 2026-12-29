// The work ahead of an arrival over time: a green triangle for the rest of
// the job in service, purple above it for the jobs in line.

import { PERIOD, SIZE, STATES, serve } from "./model.ts";

export const X0 = 18;
export const UNIT = 33;
const TOP = 12;
const BASE = TOP + 5 * UNIT;
const HEIGHT = BASE + 66;
const f = (v: number): string => String(Math.round(v * 10) / 10);
const x = (t: number): string => f(X0 + t * UNIT);
const y = (w: number): string => f(BASE - w * UNIT);
export const sec = (v: number): string => `${v.toFixed(2)} s`;

/** Handles that would overlap hang a little lower, like a fanned stack. */
export function stack(times: readonly number[]): number[] {
  const row = times.map(() => 0);
  times.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at || a.i - b.i).forEach((h, k, all) => {
    const before = all[k - 1];
    if (before && (h.at - before.at) * UNIT < 9) row[h.i] = row[before.i] + 1;
  });
  return row;
}

export function plot(times: readonly number[]): string {
  const { jobs } = serve(times);
  const shapes = [-PERIOD, 0].flatMap((o) =>
    jobs.map((j) => {
      const [a, b, e] = [j.at + o, j.start + o, j.start + o + SIZE];
      return { a, b, e, found: j.found };
    }),
  );
  const line = shapes.filter((s) => s.found > 0).map((s) => `<path class="qf-line" d="M${x(s.a)} ${y(s.found)}L${x(s.b)} ${y(0)}V${y(SIZE)}L${x(s.a)} ${y(s.found + SIZE)}Z"/>`);
  const now = shapes.map((s) => `<path class="qf-now" d="M${x(s.b)} ${y(0)}V${y(SIZE)}L${x(s.e)} ${y(0)}Z"/>`);
  const finds = jobs.map((j) => `<path class="qf-stem" d="M${x(j.at)} ${y(0)}V${y(j.found)}"/><circle class="qf-dot" cx="${x(j.at)}" cy="${y(j.found)}" r="2.6"/>`);
  return `<g clip-path="url(#qf-clip)">${line.join("")}${now.join("")}</g>${finds.join("")}`;
}

export function readout(times: readonly number[]): string {
  const { wait, clock } = serve(times);
  return `<span>Average wait <b>${sec(wait)}</b></span><span>Work ahead, averaged over the ten seconds <b>${sec(clock)}</b></span><span>Server busy <b>50%</b></span>`;
}

export const place = (at: number, row: number): string => `translate(${x(at)} ${f(BASE + 23 + row * 4)})`;

export function render(): string {
  const times = STATES.random;
  const rows = stack(times);
  const grid = [1, 2, 3, 4, 5].map((s) => `<path class="qf-grid" d="M${X0} ${y(s)}H${x(PERIOD)}"/><text x="${X0 - 5}" y="${f(BASE - s * UNIT + 4)}" text-anchor="end">${s}</text>`).join("");
  const axis = `<path class="qf-axis" d="M${X0} ${y(0)}H${x(PERIOD)}"/><text x="${X0}" y="${BASE + 13}">0 s</text><text x="${x(5)}" y="${BASE + 13}" text-anchor="middle">5 s</text><text x="${x(PERIOD)}" y="${BASE + 13}" text-anchor="end">10 s</text>`;
  const handles = times
    .map((t, i) => `<g class="qf-job" data-job="${i}" role="slider" tabindex="0" aria-label="Arrival of job ${i + 1}" aria-valuemin="0" aria-valuemax="9.95" aria-valuenow="${t}" transform="${place(t, rows[i])}"><rect class="qf-hit" x="-12" y="-6" width="24" height="26"/><rect class="qf-box" x="-5" y="-5" width="10" height="10" rx="2"/></g>`)
    .join("");
  return `<p class="qf-read" data-part="read" aria-live="polite">${readout(times)}</p>
<svg viewBox="0 0 360 ${HEIGHT}" data-part="svg" role="group" aria-label="Seconds of work ahead of an arrival, over ten seconds">
<defs><clipPath id="qf-clip"><rect x="${X0}" y="0" width="${UNIT * PERIOD}" height="${BASE}"/></clipPath></defs>
${grid}<text x="${X0 + 5}" y="${TOP - 3}">seconds of work ahead</text><g data-part="plot">${plot(times)}</g>${axis}${handles}</svg>
<p class="qf-key"><i class="qf-k-now"></i>rest of the job in service <i class="qf-k-line"></i>jobs in line <i class="qf-k-dot"></i>what an arrival finds <span>After ten seconds it all repeats.</span></p>`;
}
