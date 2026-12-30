// Markup of the second figure: three kernels on one scale, for either kind of
// task, with the copy as Linux has it or with preemption turned off around it.

import { count } from "#lib/format.ts";
import { frame, marks, plot } from "./chart.ts";
import { type Kernel, letIn, pick, PREEMPT_OFF, type Task } from "./model.ts";

// The longest wait of all states is 4,650.
const TOP = 5000;
const H = 380;
const KERNELS: Kernel[] = ["lazy", "none", "full"];

export interface State { task: Task; off: boolean }
export const START: State = { task: "ordinary", off: false };
const runs = (s: State) => KERNELS.map((k) => ({ kernel: k, run: pick(k, s.task, s.off ? PREEMPT_OFF : 0) }));

export const modelsPlot = (s: State): string => {
  const all = runs(s);
  return plot(all.map(({ kernel, run }) => ({ cls: `pw-${kernel}`, run })), TOP, H, all[0].run.ticks);
};

export const modelsRows = (s: State): string =>
  runs(s)
    .map(({ kernel, run }) => {
      const by = letIn(run).map(([rule, n]) => `${rule}, ${n}`).join("; ");
      return `<tr class="pw-${kernel}"><th scope="row"><i aria-hidden="true"></i>${kernel}</th><td>${count(run.median)}</td><td>${count(run.max)}</td><td>${by}</td></tr>`;
    })
    .join("");

const choice = (name: string, legend: string, options: [value: string, text: string][], on: string): string =>
  `<fieldset><legend>${legend}</legend>${options.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}"${v === on ? " checked" : ""} disabled><span>${t}</span></label>`).join("")}</fieldset>`;

export function renderModels(): string {
  return `<div class="pm-set">${choice("task", "The woken task is", [["ordinary", "ordinary"], ["realtime", "real-time"]], START.task)}${choice("copy", "The copy runs", [["on", "as Linux has it"], ["off", "with preemption off"]], "on")}</div>
${marks(pick("lazy", "ordinary", 0))}
${frame(modelsPlot(START), TOP, "", "Wait of the woken task against the moment its timer fired, on three kernels")}
<table><thead><tr><th scope="col">preempt=</th><th scope="col">median, µs</th><th scope="col">longest, µs</th><th scope="col">switch point, times of 94</th></tr></thead><tbody data-part="rows" aria-live="polite">${modelsRows(START)}</tbody></table>`;
}
