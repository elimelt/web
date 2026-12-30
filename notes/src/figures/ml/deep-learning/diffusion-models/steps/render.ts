// Markup for the placement figure: a few noise levels on one axis, to be
// dragged, and where the same 300 walks end when they stop at those levels,
// guided by the exact average and by the trained network.
import weights from "../../../../../../content/ml/deep-learning/diffusion-2d/weights-eight.json" with { type: "json" };
import { EIGHT_ALL } from "../data.ts";
import { cloud, outside, plane } from "../draw.ts";
import { CORNERS, SIGMAS, WIDTH, average, gaussians, landed, levels, nearest, network, noise, radius, walk, type Guess } from "../model.ts";

const LIM = 2.2;
const WALKS = 300;
/** Levels as places in SIGMAS, highest first. */
export type Plan = number[];
export const even = (k: number): Plan => levels(k).map((s) => SIGMAS.indexOf(s));
/** "even 3" or "157 1 0.3". */
export const plan = (text: string): Plan => (text.startsWith("even") ? even(Number(text.split(" ")[1])) : text.split(" ").map((s) => nearest(Number(s))));
/** With more handles than this their numbers would overlap. */
export const LABELLED = 5;
export const START: Plan = even(3);

export const WHO: [string, Guess][] = [
  ["Exact average", average(CORNERS, WIDTH)],
  ["Trained network", network(weights)],
];
const start = noise(WALKS, 1, 1);
export const ends = (at: Plan) =>
  WHO.map(([, guess]) => {
    const sigmas = at.map((t) => SIGMAS[t]);
    return walk(guess, sigmas, start.map((z) => z * sigmas[0])).states.at(-1)!;
  });

const TOP = Math.log(SIGMAS[999]);
const BOTTOM = Math.log(SIGMAS[0]);
/** Percent along the axis: the walk runs from left to right. */
export const along = (sigma: number): number => ((TOP - Math.log(sigma)) / (TOP - BOTTOM)) * 100;
export const levelAt = (percent: number): number => nearest(Math.exp(TOP - (percent / 100) * (TOP - BOTTOM)));
export const sigmaText = (s: number): string => (s >= 9.95 ? s.toFixed(0) : s >= 0.995 ? s.toFixed(1) : s.toFixed(2));
export const title = (at: Plan): string => `${at.length} step${at.length === 1 ? "" : "s"}${at.length > LABELLED ? "" : ", at σ ="}`;

export const handles = (at: Plan): string =>
  at
    .map((t, i) => {
      const s = SIGMAS[t];
      return `<div class="dst-handle" data-step="${i}" role="slider" tabindex="0" aria-label="Noise at step ${i + 1}" aria-valuemin="0.01" aria-valuemax="157" aria-valuenow="${sigmaText(s)}" style="left:${along(s).toFixed(2)}%"><b>${at.length > LABELLED ? "" : sigmaText(s)}</b></div>`;
    })
    .join("");

const sum = (counts: number[]): number => counts.reduce((a, b) => a + b);
/** The samples, and beside each cluster how many it got, once any has got some. */
export const samples = (end: Float64Array): string => {
  const out = outside(end, LIM);
  const counts = landed(end);
  const beside = sum(counts)
    ? counts.map((n, c) => `<text class="dst-count" x="${(50 + 43 * Math.cos((c * Math.PI) / 4)).toFixed(1)}" y="${(52.5 - 43 * Math.sin((c * Math.PI) / 4)).toFixed(1)}" text-anchor="middle">${n}</text>`).join("")
    : "";
  return `${cloud(end, "dst-sample", LIM)}${beside}${out ? `<text x="97" y="96" text-anchor="end">${out} outside</text>` : ""}`;
};
export const tally = (end: Float64Array): string => `${sum(landed(end))} of ${WALKS} in a cluster`;

/** How far the best guess is from the middle, at 60 levels, for noisy points of that level. */
function curve(): string {
  const n = 1200;
  const z = gaussians(4 * n, 7);
  const points = Array.from({ length: 61 }, (_, j) => {
    const sigma = Math.exp(TOP - (j / 60) * (TOP - BOTTOM));
    const noisy = Float64Array.from({ length: 2 * n }, (_, i) => CORNERS[i % 16] + WIDTH * z[i] + sigma * z[2 * n + i]);
    return `${((j / 60) * 100).toFixed(1)} ${(46 - 40 * (radius(WHO[0][1](noisy, sigma)) / Math.SQRT2)).toFixed(1)}`;
  });
  return `<svg class="dst-curve" viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="M${points.join("L")}"/></svg>`;
}

export function render(): string {
  const panels = ends(START)
    .map((end, i) => `<div><p class="dst-name"><span>${WHO[i][0]}</span> <output data-part="tally${i}">${tally(end)}</output></p>${plane(`${cloud(EIGHT_ALL.slice(0, 600), "dst-data", LIM)}<g data-part="end${i}">${samples(end)}</g>`, `${WHO[i][0]}: the clusters, and where 300 sampling runs end`)}</div>`)
    .join("");
  return `<p class="dst-title"><span data-part="title">${title(START)}</span> <button type="button" name="again" disabled hidden>Start again</button></p>
<div class="dst-axis" data-part="axis">${curve()}<span class="dst-low">best guess in the middle</span><span class="dst-high">at a cluster</span><div data-part="handles">${handles(START)}</div></div>
<p class="dst-ends"><span>pure noise</span><span>clean</span></p>
<div class="dst-panels">${panels}</div>`;
}
