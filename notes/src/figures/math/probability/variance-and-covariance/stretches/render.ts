// A still: 800 recorded runs of one program in the order they ran, and the
// average of each stretch of 100 with its standard error.

import data from "../../../../../../content/math/probability/variance-and-covariance-experiments/timings.json" with { type: "json" };

export const LENGTH = 100;
const mean = (v: number[]): number => v.reduce((s, x) => s + x, 0) / v.length;
const sd = (v: number[]): number => Math.sqrt(v.reduce((s, x) => s + (x - mean(v)) ** 2, 0) / (v.length - 1));

const times: number[] = data.a;
export const overall = mean(times);
export const stretches = Array.from({ length: times.length / LENGTH }, (_, k) => {
  const here = times.slice(k * LENGTH, (k + 1) * LENGTH);
  return { average: mean(here), error: sd(here) / Math.sqrt(LENGTH) };
});

const LOW = 15, HIGH = 40, K = 6.4, WIDTH = 328, HEIGHT = (HIGH - LOW) * K;
export const above = times.filter((t) => t > HIGH);
const fix = (v: number): string => String(Math.round(v * 10) / 10);
const across = (run: number): number => (run * WIDTH) / times.length;
const up = (t: number): number => (HIGH - t) * K;

export function render(): string {
  const dots = times.map((t, k) => (t > HIGH ? "" : `M${fix(across(k + 0.5))} ${fix(up(t))}h0`)).join("");
  const off = times.map((t, k) => (t > HIGH ? `M${fix(across(k + 0.5) - 3)} 5l3 -5l3 5` : "")).join("");
  const bars = stretches.map(({ average, error }, k) => {
    const x = across(k * LENGTH) + 3, w = across(LENGTH) - 6;
    return `<rect x="${fix(x)}" y="${fix(up(average + 2 * error))}" width="${fix(w)}" height="${fix(4 * error * K)}"/><path class="st-average" d="M${fix(x)} ${fix(up(average))}h${fix(w)}"/><text class="st-value" x="${fix(x + w / 2)}" y="${HEIGHT + 16}" text-anchor="middle">${average.toFixed(1)}</text>`;
  }).join("");
  const ticks = [15, 20, 25, 30, 35, 40].map((t) => `<text x="-7" y="${fix(up(t) + 4)}" text-anchor="end">${t}</text>`).join("");
  return `<svg viewBox="-24 -8 ${WIDTH + 30} ${HEIGHT + 30}" role="img" aria-label="800 running times in order. The averages of the eight stretches of 100 runs go from ${Math.min(...stretches.map((s) => s.average)).toFixed(1)} to ${Math.max(...stretches.map((s) => s.average)).toFixed(1)} ms, much further apart than their standard errors.">
<path class="st-edge" d="M0 0V${HEIGHT}H${WIDTH}"/><path class="st-dots" d="${dots}"/><path class="st-off" d="${off}"/>${bars}<path class="st-overall" d="M0 ${fix(up(overall))}H${WIDTH}"/>${ticks}</svg>
<p>Milliseconds, in the order of the runs. Each short line is the average of 100 runs, printed below it. The box around it extends two standard errors to either side. The dashed line is the average of all 800, ${overall.toFixed(1)}. The arrowheads mark three runs that took longer than 40 ms.</p>`;
}
