// Markup for the free GPU puzzle: 1F1B above, the reader's rule below, on one
// scale, with the earliest possible end as a line through both.

import { FLOOR, GPUS, byRule, idle, oneForwardOneBackward, zbH1, type Job, type Run } from "./model.ts";

export const START = { order: "IWF", limit: 8 };
export const LIMITS = [4, 5, 6, 7, 8];
/** One scale for every state: 1F1B is the longest. */
const SPAN = oneForwardOneBackward().end;

export const JOBS: Record<string, string> = { I: "an input gradient", W: "a weight gradient", F: "a forward pass" };
const NAME: Record<Job, string> = { F: "forward pass", I: "input gradient", W: "weight gradient", B: "whole backward pass" };
const WHERE = ["first", "second", "third"];

export function rowsHtml(run: Run): string {
  const rows = Array.from({ length: GPUS }, (_, g) => {
    const ops = run.ops.filter((o) => o.gpu === g);
    const cells = ops.map((o) => `<i class="fg-${o.job}" style="grid-column:${o.start + 1}/${o.end + 1}">${o.mb + 1}</i>`).join("");
    const label = `GPU ${g + 1}, in order: ${ops.map((o) => `${NAME[o.job]} ${o.mb + 1}`).join(", ")}`;
    return `<span class="fg-gpu">GPU ${g + 1}</span><span class="fg-track" role="img" aria-label="${label}">${cells}</span>`;
  });
  return `${rows.join("")}<span class="fg-floor" style="left:${((FLOOR / SPAN) * 100).toFixed(3)}%"></span>`;
}

export const scoreHtml = (run: Run): string =>
  `<b>Done at ${run.end}.</b> Idle ${Math.round(idle(run) * 100)}%. Most microbatches held: ${run.held.join(", ")}.`;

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
<p class="fg-rule" data-part="rule">A free GPU starts ${choice(0)} if one is ready, or else ${choice(1)}, or else ${choice(2)}. It holds at most ${select("limit", LIMITS.map((n) => [String(n), String(n)]), String(START.limit), "most microbatches held")} microbatches.</p>
<p class="fg-head"><strong data-part="name">Your rule</strong> <span data-part="score" aria-live="polite">${scoreHtml(run)}</span></p>
<div class="fg-rows" data-part="rows">${rowsHtml(run)}</div>
<p class="fg-foot"><span style="width:${((FLOOR / SPAN) * 100).toFixed(3)}%">no schedule is done before ${FLOOR}</span></p>`;
}
