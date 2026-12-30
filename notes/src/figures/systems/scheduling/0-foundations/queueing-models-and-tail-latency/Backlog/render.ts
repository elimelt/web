// Markup for the backlog: work waiting at one worker, with a step for each long request.

import { LONG } from "../Lanes/model.ts";
import { P99, SPAN, trace, type Workers } from "./model.ts";

const TALL = 150;
const f = (x: number): string => String(Math.round(x * 10) / 10);

export const CHOICES: Workers[] = [16, 20, 32];
const SHARE: Record<Workers, string> = {
  16: "Today",
  20: "A fifth of these requests now go to the new workers",
  32: "Half of these requests now go to the new workers",
};

export function plot(workers: Workers): string {
  const { line, long } = trace(workers);
  const area = line.map(([x, y]) => `L${f(x)} ${f(TALL - y)}`).join("");
  const steps = long.map(([x, y]) => `M${f(x - 4)} ${f(TALL - y)}v${-LONG}h8v${LONG}z`).join("");
  return `<path class="ba-work" d="M0 ${TALL}${area}V${TALL}z"/><path class="ba-step" d="${steps}"/>`;
}

export const mark = (workers: Workers): string => `<span>p99: ${Math.round(P99[workers])} ms</span>`;
export const markTop = (workers: Workers): string => `${f(100 - (100 * P99[workers]) / TALL)}%`;
export const says = (workers: Workers): string => `${SHARE[workers]}. Work waiting at one worker, in ms, over 1.5 seconds.`;

export function render(workers: Workers = 16): string {
  const buttons = CHOICES.map((w) => `<button type="button" data-workers="${w}" aria-pressed="${w === workers}" disabled>${w} workers</button>`).join("");
  return `<div class="ba-choice" role="group" aria-label="Number of workers">${buttons}</div>
<p class="ba-says" data-part="says" aria-live="polite">${says(workers)}</p>
<div class="ba-plot">${[40, 80, 120].map((ms) => `<span class="ba-tick" style="top:${f(100 - (100 * ms) / TALL)}%"><small>${ms}</small></span>`).join("")}<svg data-part="plot" viewBox="0 0 ${SPAN} ${TALL}" preserveAspectRatio="none" role="img" aria-label="The backlog jumps by 40 ms at each long request and wears off slowly.">${plot(workers)}</svg><div class="ba-mark" data-part="mark" style="top:${markTop(workers)}">${mark(workers)}</div></div>
<p class="ba-names"><span><i class="ba-step"></i>a 40 ms request arrives</span> <span><i class="ba-work"></i>what the next request has to wait for</span></p>`;
}
