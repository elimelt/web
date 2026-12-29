// Every CPU as a lane over 24 ms. The lanes together always have the same
// height, so that an area is a share of the machine.

import { block } from "../lanes.ts";
import { STEP, TICKS, run } from "./model.ts";

export const SIZES = [2, 4, 8, 16];
export const WINDOW = 24 * TICKS;
const ALONE = WINDOW / STEP;

export function lanesHtml(cpus: number): string {
  const lanes = Array.from({ length: cpus }, () => "");
  for (const b of run(cpus, WINDOW, true).blocks) lanes[b.cpu] += block(`mpc-${b.who}`, b.from, b.to, WINDOW);
  return lanes.map((l) => `<div>${l}</div>`).join("");
}

export const taken = (cpus: number): string => {
  const share = 50 / cpus;
  return `${share < 10 ? Math.round(share * 10) / 10 : Math.round(share)}%`;
};
export const done = (cpus: number): string => `${run(cpus, WINDOW, true).steps} of ${ALONE}`;

export function render(): string {
  const n = SIZES[0];
  const picks = SIZES.map((s) => `<label><input type="radio" name="cpus" value="${s}"${s === n ? " checked" : ""} disabled> ${s}</label>`).join(" ");
  return `<p class="mpc-key"><span>One lane per CPU:</span> <span><i class="mpc-program"></i> the program, a step at a time</span> <span><i class="mpc-other"></i> the other thread</span> <span><i class="mpc-none"></i> nobody</span></p>
<div class="mpc-lanes" data-part="lanes" role="img" aria-label="What each CPU runs during 24 ms. Whenever the other thread holds the last CPU, all the others stand idle.">${lanesHtml(n)}</div>
<p class="mpc-axis"><span>0</span><span>24 ms</span></p>
<div class="mpc-picks" role="radiogroup" aria-label="Number of CPUs"><span>CPUs, with a thread of the program on each:</span> ${picks}</div>
<div class="mpc-sums"><p><output name="taken">${taken(n)}</output> of the CPU time goes to the other thread</p>
<p><output name="done">${done(n)}</output> steps get finished</p></div>`;
}
