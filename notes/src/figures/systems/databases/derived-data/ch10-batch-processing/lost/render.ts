// Markup for the lost machine: the same work as three jobs and as one graph,
// a row for each machine and a box for each task.

import { again, beginning, done, GRAPH, JOBS, machineOf, MACHINES, type Stage } from "./model.ts";

export const START = { step: 2, lost: 2 };
const STEPS = ["the join", "the count", "the top five"];
const W = 350;
const ROW = 22;
const TOP = 44;
const BOX = 13;
/** Where each stage stands. The graph's stages stand where the reducers they replace do. */
const X = { jobs: [38, 92, 156, 210, 274, 328], graph: [38, 92, 210, 328] };
const FILE = [118, 236];
const y = (m: number): number => TOP + m * ROW;
const xOf = (x: number, s: Stage, t: number): number => (s.tasks > MACHINES.length ? x + (t < MACHINES.length ? -8 : 8) : x);

function panel(plan: Stage[], xs: number[], step: number, lost: number): string {
  const now = beginning(plan, step);
  const redo = again(plan, now, lost);
  const right = (s: number, m: number): number => xOf(xs[s], plan[s], m + plan[s].tasks - MACHINES.length) + BOX / 2;
  let wires = "";
  for (let s = 1; s < plan.length; s++) {
    const targets = plan[s].tasks;
    for (let t = 0; t < targets; t++) {
      const at = [xOf(xs[s], plan[s], t) - BOX / 2, y(machineOf(t))];
      const sources = plan[s].shuffle ? [0, 1, 2, 3] : [machineOf(t)];
      for (const m of sources) wires += `M${right(s - 1, m)} ${y(m)}L${at[0]} ${at[1]}`;
    }
  }
  const boxes = plan
    .map((s, i) =>
      Array.from({ length: s.tasks }, (_, t) => {
        const state = redo.has(`${i}:${t}`) ? "bl-again" : i < now ? "bl-done" : i === now ? "bl-now" : "bl-later";
        return `<rect class="${state}" x="${xOf(xs[i], s, t) - BOX / 2}" y="${y(machineOf(t)) - BOX / 2}" width="${BOX}" height="${BOX}" rx="2"/>`;
      }).join(""),
    )
    .join("");
  const files = plan === JOBS ? FILE.map((x, i) => `<rect class="bl-file${step > i ? "" : " bl-unwritten"}" x="${x + 2}" y="${TOP - 10}" width="10" height="${ROW * 3 + 20}" rx="3"/>`).join("") : "";
  const names = plan.map((s, i) => `<text x="${Math.min(xs[i], W - 17)}" y="${TOP - 17}" text-anchor="middle">${s.name}</text>`).join("");
  const machines = MACHINES.map((m, i) => `<text class="${i === lost ? "bl-x" : ""}" x="8" y="${y(i) + 4}" text-anchor="middle">${m}</text>`).join("");
  return `<rect class="bl-lost" x="0" y="${y(lost) - ROW / 2 + 1}" width="${W}" height="${ROW - 2}"/><path class="bl-wire" d="${wires}"/>${files}${boxes}${names}${machines}${files ? FILE.map((x) => `<text class="bl-small" x="${x + 7}" y="${TOP + ROW * 3 + 24}" text-anchor="middle">file, 3 copies</text>`).join("") : ""}`;
}

const label = (plan: Stage[], step: number, lost: number): string => {
  const now = beginning(plan, step);
  const n = again(plan, now, lost).size;
  return `<b>${n}</b> of the ${done(plan, now)} finished tasks ${n === 1 ? "runs" : "run"} again`;
};

export function bodyHtml(step: number, lost: number): string {
  const draw = (title: string, plan: Stage[], xs: number[], h: number) =>
    `<div class="bl-panel"><p class="bl-title"><span>${title}</span> <span class="bl-n">${label(plan, step, lost)}</span></p><svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${title}, machine ${MACHINES[lost]} lost">${panel(plan, xs, step, lost)}</svg></div>`;
  return draw("Three jobs, with files between", JOBS, X.jobs, 142) + draw("One graph of operators", GRAPH, X.graph, 124);
}

const radios = (name: string, options: string[], on: number): string =>
  options.map((o, i) => `<label><input type="radio" name="${name}" value="${i}"${i === on ? " checked" : ""} disabled> ${o}</label>`).join("");

export function render(): string {
  return `<div class="bl-sets"><fieldset><legend>Machine lost</legend>${radios("lost", MACHINES, START.lost)}</fieldset><fieldset><legend>just before the shuffle for</legend>${radios("step", STEPS, START.step)}</fieldset></div>
<div class="bl-body" data-part="body">${bodyHtml(START.step, START.lost)}</div>
<p class="bl-legend"><i class="bl-k-done"></i>finished <i class="bl-k-again"></i>has to run again <i class="bl-k-now"></i>about to run</p>`;
}
