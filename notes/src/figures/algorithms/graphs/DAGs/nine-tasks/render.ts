// Markup for the nine tasks: the graph, the list to take tasks from (the first
// figure leaves it out), and a chart of who does what when. The axis is 18 hours in every state, the
// slowest that any list can be.

import { ARROWS, CHAIN_FIRST, IN_ORDER, chain, hours, isDropped, run, same, slowest, type Setting } from "./model.ts";

const AXIS = 18;
const ROW = 32;
const pct = (h: number) => `${((h / AXIS) * 100).toFixed(3)}%`;
const onChain = (task: number) => (task === 1 || task === 9 ? " nt-chain" : "");

const PLACES: Record<number, [number, number]> = { 1: [0, 0], 2: [0, 36], 3: [0, 72], 4: [0, 108], 9: [148, 0], 5: [148, 48], 6: [148, 84], 7: [148, 120], 8: [148, 156] };
const [BOX_W, BOX_H] = [62, 26];

export function graphHtml(s: Setting): string {
  const lines = ARROWS.map((a) => {
    const [[x1, y1], [x2, y2]] = [PLACES[a[0]], PLACES[a[1]]];
    const [ax, ay, bx, by] = [x1 + BOX_W + 2, y1 + BOX_H / 2, x2 - 3, y2 + BOX_H / 2];
    const turn = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
    const gone = isDropped(s, a);
    const line = `<path d="M${ax} ${ay}L${bx - 3} ${(by - (3 * (by - ay)) / (bx - ax)).toFixed(1)}" class="nt-line"${gone ? ' stroke-dasharray="2 5"' : ""}/>`;
    return gone ? line : `${line}<path class="nt-head" d="M0 0L-8 -4L-8 4Z" transform="translate(${bx} ${by}) rotate(${turn.toFixed(1)})"/>`;
  });
  const boxes = IN_ORDER.map((t) => {
    const [x, y] = PLACES[t];
    return `<span class="nt-box${onChain(t)}" style="left:${x}px;top:${y}px"><b>${t}</b> ${hours(s, t)} h</span>`;
  });
  const label = `Task 9 waits for 1. ${s.dropped ? "Tasks 7 and 8 wait" : "Tasks 5, 6, 7 and 8 wait"} for 4. The others wait for nothing.`;
  return `<svg viewBox="0 0 210 182" width="210" height="182" role="img" aria-label="${label}">${lines.join("")}</svg>${boxes.join("")}`;
}

export function listHtml(s: Setting, live: boolean): string {
  return s.list.map((t) => `<button type="button" class="nt-task${onChain(t)}" data-task="${t}" aria-label="Task ${t}: move to the front of the list"${live ? "" : " disabled"}>${t}</button>`).join("");
}

/** One bar for each task, in the order of their numbers, so that a bar keeps its element and slides. */
export function barStyles(s: Setting): { style: string; label: string }[] {
  const { jobs } = run(s);
  return IN_ORDER.map((t) => {
    const j = jobs.find((x) => x.task === t)!;
    return { style: `left:${pct(j.start)};width:${pct(j.end - j.start)};top:${j.worker * ROW}px`, label: `Task ${t}: worker ${j.worker + 1}, hour ${j.start} to ${j.end}` };
  });
}

export const ruleStyle = (s: Setting): string => `left:${pct(chain(s))}`;
export const ruleText = (s: Setting): string => `1, then 9: ${chain(s)} h`;

export function verdictHtml(s: Setting): string {
  const { jobs, end } = run(s);
  const start = jobs.find((j) => j.task === 9)!.start;
  const [low, high] = [chain(s), slowest(s)];
  const place = end === low ? " No list is faster." : end === high ? " No list is slower." : "";
  return `Finished after <b>${end} hours</b>. Task 9 started at hour ${start}.${place}`;
}

export function render(s: Setting, withList: boolean): string {
  const bars = barStyles(s)
    .map((b, i) => `<span class="nt-bar${onChain(i + 1)}" data-bar="${i + 1}" role="img" aria-label="${b.label}" style="${b.style}">${i + 1}</span>`)
    .join("");
  const rows = [1, 2, 3, 4].map((w) => `<span class="nt-row${w > s.workers ? " nt-away" : ""}" data-row="${w}">${w}</span>`).join("");
  const ticks = [0, 3, 6, 9, 12, 15, 18].map((h) => `<i style="left:${pct(h)}">${h}${h === AXIS ? " h" : ""}</i>`).join("");
  const toggle = (name: string, on: boolean, text: string) => `<label><input type="checkbox" name="${name}"${on ? " checked" : ""} disabled> ${text}</label>`;
  const preset = (value: string, list: number[], text: string) => `<button type="button" name="preset" value="${value}" aria-pressed="${same(s.list, list)}" disabled>${text}</button>`;
  const list = `
<div class="nt-list"><p>The list. Press a task to put it first.</p><div class="nt-tasks" data-part="list" role="group" aria-label="The list">${listHtml(s, false)}</div>
<div class="nt-presets" role="group" aria-label="Preset lists">${preset("order", IN_ORDER, "1 to 9")}${preset("chain", CHAIN_FIRST, "longest chain first")}</div></div>`;
  return `<div class="nt-top"><div class="nt-graph" data-part="graph">${graphHtml(s)}</div>
<div class="nt-side"><div class="nt-help" role="group" aria-label="Changes to the workers and tasks">${toggle("worker", s.workers === 4, "a fourth worker")}${toggle("shorter", s.shorter, "every task an hour shorter")}${toggle("dropped", s.dropped, "5 and 6 don’t wait for 4")}</div>${withList ? list : ""}</div></div>
<div class="nt-chart"><p class="nt-worker">worker</p><div class="nt-rows">${rows}</div><div class="nt-plot"><span class="nt-rule" data-part="rule" style="${ruleStyle(s)}"><b>${ruleText(s)}</b></span>${bars}<div class="nt-axis" aria-hidden="true">${ticks}</div></div></div>
<p class="nt-verdict" data-part="verdict" aria-live="polite">${verdictHtml(s)}</p>`;
}
