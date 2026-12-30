// Two still strips, computed when the page is built: the guesses during one
// walk on 200 points of a spiral, and guided walks on the eight clusters.
import spiralFile from "../../../../../../content/ml/deep-learning/diffusion-2d/points-spiral.json" with { type: "json" };
import { EIGHT_ALL } from "../data.ts";
import { cloud, plane } from "../draw.ts";
import { average, corner, flat, guided, levels, noise, walk } from "../model.ts";

const SPIRAL = flat(spiralFile.points, 200);
const WALKERS = 300;

/** Places in the 50-step walk that the strip shows. */
const SHOWN = [12, 28, 36, 42, 49];

export function unfolding(): string {
  const run = walk(average(SPIRAL), levels(50), noise(WALKERS, 1));
  return SHOWN.map((i) => {
    const s = run.sigmas[i];
    const text = `σ = ${s >= 10 ? s.toFixed(0) : s >= 0.1 ? s.toFixed(1) : s.toFixed(2)}`;
    return `<div>${plane(cloud(SPIRAL, "dstr-data", 2.4) + cloud(run.guesses[i], "dstr-guess", 2.4), `Best guesses at ${text}`)}<p>${text}</p></div>`;
  }).join("");
}

export const WANTED = [1, 2, 3];
export const WEIGHTS = [0, 1, 3];
export function guidedRuns() {
  const wanted = EIGHT_ALL.filter((_, i) => WANTED.includes(corner(EIGHT_ALL[i & ~1], EIGHT_ALL[i | 1])));
  return WEIGHTS.map((weight) => {
    const end = walk(guided(average(wanted), average(EIGHT_ALL), weight), levels(50), noise(WALKERS, 1)).states.at(-1)!;
    const counts = Array<number>(8).fill(0);
    for (let i = 0; i < end.length; i += 2) counts[corner(end[i], end[i + 1])]++;
    return { weight, end, wanted, counts };
  });
}

export function guidedStrip(): string {
  return guidedRuns()
    .map(({ weight, end, wanted, counts }) => {
      const label = WANTED.map((c) => {
        const angle = (Math.PI / 4) * c;
        return `<text x="${(50 + 43 * Math.cos(angle)).toFixed(1)}" y="${(50 - 38 * Math.sin(angle)).toFixed(1)}" text-anchor="middle">${counts[c]}</text>`;
      }).join("");
      return `<div>${plane(cloud(EIGHT_ALL.slice(0, 600), "dstr-data", 2.7) + cloud(wanted, "dstr-wanted", 2.7) + cloud(end, "dstr-sample", 2.7) + label, `Weight ${weight}: ${WANTED.map((c) => counts[c]).join(", ")} samples in the three wanted clusters`, "10 4 80 81")}<p>w = ${weight}</p></div>`;
    })
    .join("");
}
