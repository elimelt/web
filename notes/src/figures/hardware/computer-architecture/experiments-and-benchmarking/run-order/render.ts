// Markup for the session. Places are percentages of the plot, so nothing here
// depends on a measured size, and the marks and letters keep their own.

import { MACHINES, MAX_RUNS, session, type Machine } from "./model.ts";

export const START: { order: string; machine: Machine } = { order: "AAAAABBBBB", machine: "settles" };

// Time per run, from the bottom of the plot to its top.
const LOW = 0.97;
const HIGH = 1.13;
export const height = (time: number): number => (100 * (HIGH - time)) / (HIGH - LOW);
const pc = (x: number): string => `${+x.toFixed(3)}%`;

const percent = (x: number): string => `${(Math.abs(x) * 100).toFixed(1).replace(/\.0$/, "")}%`;

export function verdict(speedup: number): string {
  if (Number.isNaN(speedup)) return "Give each version at least one run.";
  if (Math.abs(speedup) < 0.0005) return "They say that <strong>B is no faster and no slower</strong>.";
  return `They say that <strong>B is ${percent(speedup)} ${speedup > 0 ? "faster" : "slower"}</strong>.`;
}

/** What A would take at each moment, as a line through the middles of the runs. */
export function curve(order: string, machine: Machine): string {
  const n = Math.max(order.length, 1);
  return Array.from({ length: n }, (_, k) => `${k ? "L" : "M"}${+((100 * (k + 0.5)) / n).toFixed(3)} ${+height(MACHINES[machine].time(k)).toFixed(3)}`).join("");
}

export function plot(order: string, machine: Machine): string {
  const { times, a, b } = session(order, machine);
  const n = order.length;
  const wide = 100 / Math.max(n, 1);
  const runs = times
    .map((t, k) => {
      const v = order[k];
      return `<button type="button" class="ro-run ro-${v}" data-run="${k}" style="left:${pc(k * wide)};width:${pc(wide)}" aria-label="Run ${k + 1}: version ${v}. Swap it."><i style="top:${pc(height(t))}">${v}</i></button>`;
    })
    .join("");
  // Two averages close together: their names move apart, the lines stay.
  const gap = Math.abs(height(a) - height(b));
  const push = gap < 11 ? (11 - gap) / 2 : 0;
  const mean = (v: "A" | "B", at: number, sign: number) =>
    Number.isNaN(at) ? "" : `<div class="ro-mean ro-${v}" style="top:${pc(height(at))}"></div><span class="ro-name ro-${v}" style="top:${pc(height(at) + sign * push)}">${v} ${(at * 100).toFixed(1)}</span>`;
  const aBelow = height(a) > height(b) ? 1 : -1;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="ro-curve" fill="none" d="${curve(order, machine)}"/></svg>
${mean("A", a, aBelow)}${mean("B", b, -aBelow)}${runs}`;
}

export const dense = (order: string): string => (order.length > 14 ? "ro-dots" : "");

/** `id` keeps the fields of two sessions on one page apart. */
export function render(id = "session", { order, machine } = START): string {
  const machines = (Object.keys(MACHINES) as Machine[])
    .map((m) => `<label><input type="radio" name="machine-${id}" value="${m}"${m === machine ? " checked" : ""} disabled><span>${MACHINES[m].name}</span></label>`)
    .join("");
  return `<p class="ro-top">Time of each run, simulated</p>
<div class="ro-plot ${dense(order)}" data-part="plot">${plot(order, machine)}</div>
<p class="ro-key"><span><i class="ro-line"></i> what A takes at that moment</span> <span><i class="ro-dash ro-A"></i><i class="ro-dash ro-B"></i> averages</span> <span>(100 = A undisturbed)</span></p>
<div class="ro-order"><label for="order-${id}">Runs, in order</label>
<input id="order-${id}" name="order" type="text" value="${order}" maxlength="${MAX_RUNS}" spellcheck="false" autocomplete="off" autocapitalize="characters" disabled>
<button type="button" name="shuffle" disabled>Shuffle</button></div>
<p class="ro-verdict"><span data-part="verdict" aria-live="polite">${verdict(session(order, machine).speedup)}</span> In truth B is 2% faster.</p>
<fieldset class="ro-machines"><legend>The machine</legend>${machines}</fieldset>`;
}
