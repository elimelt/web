import { GAP, SPAN, STATES, area, rest, wait } from "./model.ts";

export const X0 = 10;
export const UNIT = 17;
export const BASE = 189;
const f = (v: number): string => String(Math.round(v * 10) / 10);
export const short = (v: number): string => (v < 0.095 ? v.toFixed(2) : v < 9.95 ? v.toFixed(1) : v.toFixed(0));

const starts = (sizes: readonly number[]): number[] => {
  let t = GAP / 2;
  return sizes.map((s) => {
    const at = t;
    t += s + GAP;
    return at;
  });
};

export function plot(sizes: readonly number[]): string {
  const at = starts(sizes);
  const mean = BASE - rest(sizes) * UNIT;
  const shapes = sizes.map((s, i) => {
    const x = X0 + at[i] * UNIT;
    return `<path class="qr-rest" d="M${f(x)} ${BASE}V${f(BASE - s * UNIT)}L${f(x + s * UNIT)} ${BASE}Z"/><text x="${f(x + (s * UNIT) / 2)}" y="${BASE + 14}" text-anchor="middle">${short(area(s))}</text>`;
  });
  return `${shapes.join("")}<path class="qr-mean" d="M${X0} ${f(mean)}H${X0 + SPAN * UNIT}"/>`;
}

export const spot = (sizes: readonly number[], i: number): string => `translate(${f(X0 + starts(sizes)[i] * UNIT)} ${f(BASE - sizes[i] * UNIT)})`;

export const readout = (sizes: readonly number[]): string =>
  `<span>Average height (dashed) <b>${rest(sizes).toFixed(2)} s</b></span><span>Average wait if such jobs come at random <b>${wait(sizes).toFixed(2)} s</b></span><span>Server busy <b>10 s of 20</b></span>`;

export function render(): string {
  const sizes = STATES.mixed;
  const grid = [2, 4, 6, 8].map((s) => `<path class="qr-grid" d="M${X0} ${BASE - s * UNIT}H${X0 + SPAN * UNIT}"/><text x="${X0 + SPAN * UNIT}" y="${BASE - s * UNIT - 3}" text-anchor="end">${s} s</text>`).join("");
  const handles = sizes
    .map((s, i) => `<g class="qr-top" data-job="${i}" role="slider" tabindex="0" aria-label="Size of job ${i + 1}" aria-valuemin="0.1" aria-valuemax="9.6" aria-valuenow="${s}" transform="${spot(sizes, i)}"><circle class="qr-hit" r="15"/><circle class="qr-knob" r="4.5"/></g>`)
    .join("");
  return `<p class="qr-read" data-part="read" aria-live="polite">${readout(sizes)}</p>
<svg viewBox="0 0 360 ${BASE + 34}" data-part="svg" role="group" aria-label="What is left of the job in service, over twenty seconds">
<text x="${X0}" y="11">what is left of the job in service</text>
${grid}<path class="qr-axis" d="M${X0} ${BASE}H${X0 + SPAN * UNIT}"/><g data-part="plot">${plot(sizes)}</g>${handles}
<text x="${X0}" y="${BASE + 30}">area of each triangle, size² / 2</text><text x="${X0 + SPAN * UNIT}" y="${BASE + 30}" text-anchor="end">20 s</text></svg>`;
}
