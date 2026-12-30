// Markup for the free GPU figure: 1F1B above, a priority order below, on one
// scale, with the earliest possible end as a line behind both. On a phone only
// the first and the last microbatch keep their numbers, and weight gradients none.

import { FLOOR, GPUS, MICROBATCHES, byRule, idle, oneForwardOneBackward, zbH1, type Job, type Run } from "./model.ts";

export const START = { order: "IFW", limit: 8 };
export const LIMITS = [4, 5, 6, 7, 8];
/** One scale for every state: 1F1B is the longest. */
const SPAN = oneForwardOneBackward().end;
const at = (t: number) => `${((t / SPAN) * 100).toFixed(3)}%`;

export const JOBS: Record<string, string> = { I: "input gradient", W: "weight gradient", F: "forward pass" };
const NAME: Record<Job, string> = { F: "forward pass", I: "input gradient", W: "weight gradient", B: "whole backward pass" };
const WHERE = ["first", "second", "third"];

export function rowsHtml(run: Run): string {
  const rows = Array.from({ length: GPUS }, (_, g) => {
    const ops = run.ops.filter((o) => o.gpu === g);
    const cells = ops.map((o) => `<i class="fg-${o.job}${o.mb > 0 && o.mb < MICROBATCHES - 1 ? " fg-mid" : ""}" style="grid-column:${o.start + 1}/${o.end + 1}">${o.mb + 1}</i>`).join("");
    const label = `GPU ${g + 1}, in order: ${ops.map((o) => `${NAME[o.job]} ${o.mb + 1}`).join(", ")}`;
    return `<span class="fg-gpu">GPU ${g + 1}</span><span class="fg-track" role="img" aria-label="${label}">${cells}</span>`;
  });
  const ticks = [0, 10, 20, FLOOR].map((t) => `<span class="fg-tick${t === FLOOR ? " fg-least" : ""}" style="left:${at(t)}">${t}</span>`).join("");
  return `${rows.join("")}<span class="fg-floor" style="left:${at(FLOOR)}"></span><span class="fg-axis" aria-hidden="true">${ticks}</span>`;
}

export const scoreHtml = (run: Run): string =>
  `<b>Ends at ${run.end}.</b> Idle ${Math.round(idle(run) * 100)}%. GPUs 1 to 4 hold at most ${run.held.join(", ")} microbatches.`;

const select = (name: string, options: [string, string][], chosen: string, label: string): string =>
  `<select name="${name}" aria-label="${label}" disabled>${options.map(([v, text]) => `<option value="${v}"${v === chosen ? " selected" : ""}>${text}</option>`).join("")}</select>`;

/** A state is an order and a limit, "IFW 5", or "ZB-H1". */
export const runFor = (state: string): Run => {
  const [order, limit] = state.split(" ");
  return state === "ZB-H1" ? zbH1() : byRule(order, Number(limit));
};

export function render(): string {
  const base = oneForwardOneBackward();
  const run = byRule(START.order, START.limit);
  const choice = (i: number) => select(`job${i}`, Object.entries(JOBS), START.order[i], `${WHERE[i]} choice`);
  const key = (["F", "I", "W", "B"] as Job[]).map((j) => `<span><i class="fg-${j}">1</i> ${NAME[j]}</span>`).join("");
  return `<p class="fg-key">${key}</p>
<p class="fg-head"><strong>1F1B</strong> <span>${scoreHtml(base)}</span></p>
<div class="fg-rows">${rowsHtml(base)}</div>
<p class="fg-rule" data-part="rule">Priority of a free GPU: ${choice(0)}, then ${choice(1)}, then ${choice(2)}, holding at most ${select("limit", LIMITS.map((n) => [String(n), String(n)]), String(START.limit), "most microbatches held")} microbatches.</p>
<p class="fg-head"><strong data-part="name">Split backward pass</strong> <span data-part="score" aria-live="polite">${scoreHtml(run)}</span></p>
<div class="fg-rows" data-part="rows">${rowsHtml(run)}</div>
<p class="fg-foot">The line at ${FLOOR} marks the shortest possible step with one stage on each GPU.</p>`;
}
