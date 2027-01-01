// One row per recording: the two functions' shares, joined by a line, over the
// band that two standard errors make. No script.

import { count } from "#lib/format.ts";
import { CENTRE, RATES, standardError, type Recording } from "./model.ts";

const MAX = 0.45;
const at = (share: number): string => `${((100 * share) / MAX).toFixed(2)}%`;
const pc = (x: number): string => `${(100 * x).toFixed(1)}%`;

function row(r: Recording, i: number): string {
  const [from, to] = [Math.min(r.ends, r.apply), Math.max(r.ends, r.apply)];
  const title = `Recording ${i + 1}: _findBracketEnds ${pc(r.ends)}, __applyPattern ${pc(r.apply)}, ${count(r.samples)} samples`;
  return `<div class="ff-row" title="${title}"><i class="ff-line" style="left:${at(from)};width:${at(to - from)}"></i><i class="ff-apply" style="left:${at(r.apply)}"></i><i class="ff-ends" style="left:${at(r.ends)}"></i></div>`;
}

export function render(): string {
  const groups = RATES.map(({ rate, recordings, samples }) => {
    const two = 2 * standardError(CENTRE, samples);
    return `<div class="ff-group"><p class="ff-rate"><b>${rate} Hz</b> ${count(Math.round(samples))} samples each</p><div class="ff-rows"><i class="ff-band" style="left:${at(CENTRE - two)};width:${at(2 * two)}"></i>${recordings.map(row).join("")}</div></div>`;
  }).join("");
  const ticks = [0, 0.1, 0.2, 0.3, 0.4].map((t) => `<span style="left:${at(t)}">${100 * t}%</span>`).join("");
  return `<p class="ff-key"><span><i class="ff-ends"></i>_findBracketEnds</span> <span><i class="ff-apply"></i>__applyPattern</span></p>
${groups}<div class="ff-group"><p class="ff-rate"></p><div class="ff-axis">${ticks}</div></div>
<p class="ff-note">Share of self time in fifteen recordings of the same work, one line each. The grey band is two standard errors either side of ${pc(CENTRE)}, the two functions’ average at 1000 Hz.</p>`;
}
