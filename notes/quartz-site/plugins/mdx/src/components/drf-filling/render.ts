// Markup for the progressive filling figure. The build renders the finished
// run of the preset; the client redraws the chart, the per-user results and
// the narration with these same functions as the reader steps or edits.

import { esc } from "../../shared/format";
import {
  dominant,
  dominantResource,
  fill,
  partitionTasks,
  POLICIES,
  preset,
  RES,
  tasksAt,
  UNIT,
  used,
  type Instance,
  type Policy,
  type Run,
} from "./model";

export interface Props {
  preset?: string;
}

export interface State {
  id: string;
  policy: Policy;
  inst: Instance;
  run: Run;
  step: number;
}

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  const run = fill(p.inst, p.policy);
  return { id: p.id, policy: p.policy, inst: p.inst, run, step: run.steps.length };
}

export function recompute(state: State): void {
  state.run = fill(state.inst, state.policy);
  state.step = state.run.steps.length;
}

const W = 460;
const LEFT = 74;
const BAR = W - LEFT - 84;
const COLORS = ["df-u0", "df-u1", "df-u2", "df-u3"];
const f3 = (x: number) => x.toFixed(3);
const amount = (r: number, x: number) => `${+x.toFixed(2)} ${UNIT[r]}`;
const metricName: Record<Policy, string> = { drf: "dominant share", asset: "sum of shares", cpu: "CPU share" };
const metricPlural: Record<Policy, string> = { drf: "dominant shares", asset: "sums of shares", cpu: "CPU shares" };

export function chart(state: State): string {
  const { inst, run } = state;
  const n = inst.users.length;
  const tasks = tasksAt(run, n, state.step);
  const last = state.step > 0 ? run.steps[state.step - 1].user : -1;
  const parts: string[] = [];
  let y = 8;
  // One bar per resource: each granted task is a block in its user's color.
  parts.push(`<text class="df-head" x="0" y="${y + 10}">Cluster</text>`);
  y += 20;
  const use = used(inst, tasks);
  for (let r = 0; r < 2; r++) {
    const cap = inst.cap[r];
    parts.push(`<text class="df-label" x="${LEFT - 10}" y="${y + 16}" text-anchor="end">${RES[r]}</text>`);
    parts.push(`<rect class="df-free" x="${LEFT}" y="${y}" width="${BAR}" height="24" rx="3"/>`);
    if (cap > 0 && cap <= 64) {
      for (let k = 1; k < cap; k++) {
        const x = LEFT + (BAR * k) / cap;
        parts.push(`<line class="df-tick" x1="${x}" x2="${x}" y1="${y + 19}" y2="${y + 24}"/>`);
      }
    }
    let x = LEFT;
    inst.users.forEach((u, i) => {
      const w = cap > 0 ? (BAR * u.demand[r]) / cap : 0;
      for (let k = 0; k < tasks[i]; k++) {
        const isLast = i === last && k === tasks[i] - 1 ? " df-last" : "";
        if (w > 0) parts.push(`<rect class="df-block ${COLORS[i]}${isLast}" x="${x}" y="${y}" width="${w}" height="24"/>`);
        x += w;
      }
    });
    parts.push(`<text class="df-value" x="${LEFT + BAR + 6}" y="${y + 16}">${+use[r].toFixed(2)}/${cap} ${UNIT[r]}</text>`);
    y += 30;
  }
  // The fairness metric DRF equalizes: each user's dominant share.
  y += 10;
  parts.push(`<text class="df-head" x="0" y="${y + 10}">Dominant share</text>`);
  y += 20;
  const top = y;
  inst.users.forEach((u, i) => {
    const d = dominant(inst, tasks, i);
    const res = RES[dominantResource(inst, i)];
    parts.push(`<text class="df-label" x="${LEFT - 10}" y="${y + 13}" text-anchor="end">${esc(u.name)}</text>`);
    parts.push(`<rect class="df-track" x="${LEFT}" y="${y}" width="${BAR}" height="18" rx="3"/>`);
    parts.push(`<rect class="df-share ${COLORS[i]}" x="${LEFT}" y="${y}" width="${BAR * Math.min(1, d)}" height="18" rx="3"/>`);
    parts.push(`<text class="df-value" x="${LEFT + BAR + 6}" y="${y + 13}">${f3(d)}</text>`);
    parts.push(`<text class="df-res" x="${LEFT + 6}" y="${y + 13}">${tasks[i]} task${tasks[i] === 1 ? "" : "s"}, ${res}</text>`);
    y += 23;
  });
  // 1/n: the dominant share of a static equal partition.
  const xn = LEFT + BAR / n;
  parts.push(`<line class="df-even" x1="${xn}" x2="${xn}" y1="${top - 4}" y2="${y}"/>`);
  parts.push(`<text class="df-even-label" x="${xn}" y="${y + 11}" text-anchor="middle">1/${n}</text>`);
  y += 16;
  const aria = inst.users.map((u, i) => `${u.name} ${tasks[i]} tasks, dominant share ${f3(dominant(inst, tasks, i))}`).join("; ");
  return `<svg class="df-svg" viewBox="0 0 ${W} ${y}" role="img" aria-label="${esc(`After ${state.step} grants: ${aria}.`)}">${parts.join("")}</svg>`;
}

export function results(state: State): string[] {
  const { inst, run } = state;
  const tasks = tasksAt(run, inst.users.length, state.step);
  return inst.users.map((_, i) => {
    const p = partitionTasks(inst, i);
    const below = state.step === run.steps.length && tasks[i] < p ? " df-below" : "";
    return `<span class="df-got${below}">${tasks[i]}</span> <span class="df-part">(1/${inst.users.length} slice: ${p})</span>`;
  });
}

function stopText(state: State): string {
  const { inst, run } = state;
  if (run.stop === "empty") return "No task fits in the cluster at all.";
  if (run.stop === "limit") return `Stopped after ${run.steps.length} grants (the figure's limit).`;
  const tasks = run.final;
  const use = used(inst, tasks);
  const full = [0, 1].filter((r) => inst.users.some((u) => u.demand[r] > 0 && use[r] + u.demand[r] > inst.cap[r] + 1e-9));
  const fullText = full.map((r) => `${+use[r].toFixed(2)} of ${inst.cap[r]} ${UNIT[r]} used`).join(", ");
  let text = `No user's next task fits (${fullText}).`;
  const below = inst.users.map((u, i) => ({ u, i, p: partitionTasks(inst, i) })).filter((x) => tasks[x.i] < x.p);
  for (const b of below) {
    text += ` ${esc(b.u.name)} ends with ${tasks[b.i]} task${tasks[b.i] === 1 ? "" : "s"}, fewer than the ${b.p} it could run on a static 1/${inst.users.length} slice of the cluster, so this allocation violates sharing incentive.`;
  }
  return text;
}

export function narration(state: State): string {
  const { inst, run, policy } = state;
  const name = metricName[policy];
  if (state.step === 0) {
    return `No tasks granted yet. At each step the user with the lowest ${name} receives one more task, if that task still fits.`;
  }
  const s = run.steps[state.step - 1];
  const u = inst.users[s.user];
  const vals = inst.users.map((x, i) => `${esc(x.name)} ${f3(s.before[i])}`).join(", ");
  let text = `Grant ${state.step}: the ${metricPlural[policy]} were ${vals}. `;
  const blocked = inst.users.map((x, i) => (s.fits[i] ? "" : esc(x.name))).filter(Boolean);
  const tied = inst.users.some((_, i) => i !== s.user && s.fits[i] && Math.abs(s.before[i] - s.before[s.user]) < 1e-12);
  text += `${esc(u.name)} had the lowest${tied ? " (a tie, which goes to the earlier user)" : ""}${blocked.length ? ` among users whose next task fits (${blocked.join(", ")}'s does not)` : ""}, so ${esc(u.name)} receives a task of ${amount(0, u.demand[0])} and ${amount(1, u.demand[1])}.`;
  if (state.step === run.steps.length) text += " " + stopText(state);
  return text;
}

export function stepLabel(state: State): string {
  return `${state.step} / ${state.run.steps.length}`;
}

function numberInput(name: string, value: number, label: string, max: number): string {
  return `<input type="number" name="${name}" value="${value}" min="0" max="${max}" step="1" inputmode="numeric" aria-label="${esc(label)}" disabled>`;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const { inst } = state;
  const res = results(state);
  const options = POLICIES.map((p) => `<option value="${p.id}"${p.id === state.policy ? " selected" : ""}>${esc(p.label)}</option>`).join("");
  const rows = inst.users
    .map(
      (u, i) =>
        `<tr><th scope="row"><span class="df-swatch ${COLORS[i]}"></span>${esc(u.name)}</th>` +
        `<td>${numberInput(`d${i}0`, u.demand[0], `${u.name}: CPUs per task`, 64)}</td>` +
        `<td>${numberInput(`d${i}1`, u.demand[1], `${u.name}: GB per task`, 128)}</td>` +
        `<td data-part="res${i}">${res[i]}</td></tr>`,
    )
    .join("");
  return `<figure class="df" data-preset="${esc(state.id)}">
<div class="df-controls">
<label>Policy <select name="policy" disabled>${options}</select></label>
<span class="df-cap">Cluster ${numberInput("c0", inst.cap[0], "Cluster CPUs", 64)} CPU ${numberInput("c1", inst.cap[1], "Cluster memory in GB", 128)} GB</span>
</div>
<table class="df-users"><thead><tr><th>User</th><th>CPU / task</th><th>GB / task</th><th>Tasks</th></tr></thead><tbody>${rows}</tbody></table>
<div class="df-chart" data-part="chart">${chart(state)}</div>
<div class="df-steps">
<button type="button" name="first" aria-label="Back to the start" disabled>⏮</button>
<button type="button" name="prev" aria-label="Previous grant" disabled>◀</button>
<button type="button" name="next" aria-label="Next grant" disabled>▶</button>
<button type="button" name="last" aria-label="Finish the run" disabled>⏭</button>
<output name="step">${stepLabel(state)}</output>
</div>
<p class="df-narration" data-part="narration" aria-live="polite">${narration(state)}</p>
</figure>`;
}
