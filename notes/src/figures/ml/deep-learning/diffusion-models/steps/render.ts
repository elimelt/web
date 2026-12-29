// Markup for the step-count figure: where the same 300 walks end after k
// steps, guided by the exact average and by the trained network. Every k is
// run when the page is built; the slider shows one of them.
import weights from "../../../../../../content/ml/deep-learning/diffusion-2d/weights-eight.json" with { type: "json" };
import { EIGHT_ALL } from "../data.ts";
import { cloud, outside, plane } from "../draw.ts";
import { CORNERS, WIDTH, average, levels, network, noise, walk, type Guess } from "../model.ts";

export const COUNTS = [1, 2, 3, 4, 5, 7, 10, 20, 50];
/** The slider opens on three steps. */
export const OPEN = 2;
const LIM = 3.2;
export const steps = (k: number): string => `${k} step${k === 1 ? "" : "s"}`;

export const WHO: [string, Guess][] = [
  ["Exact average", average(CORNERS, WIDTH)],
  ["Trained network", network(weights)],
];

export function render(): string {
  const start = noise(300, 1);
  const panels = WHO.map(([name, guess]) => {
    const runs = COUNTS.map((k, i) => {
      const end = walk(guess, levels(k), start).states.at(-1)!;
      const out = outside(end, LIM);
      return `<g data-run="${i}"${i === OPEN ? "" : " hidden"}>${cloud(end, "dst-sample", LIM)}${out ? `<text x="97" y="96" text-anchor="end">${out} outside</text>` : ""}</g>`;
    }).join("");
    return `<div><p class="dst-name">${name}</p>${plane(cloud(EIGHT_ALL.slice(0, 600), "dst-data", LIM) + runs, `${name}: the data, and where 300 walks end`)}</div>`;
  }).join("");
  return `<label class="dst-slider"><span>From pure noise in <output name="count">${steps(COUNTS[OPEN])}</output></span><input type="range" name="which" min="0" max="${COUNTS.length - 1}" step="1" value="${OPEN}" aria-label="Number of steps" aria-valuetext="${steps(COUNTS[OPEN])}" disabled></label>
<div class="dst-panels">${panels}</div>`;
}
