// Markup for the rollout replay: a slider over the recorded writes of one phase (the initial create or the
// rolling update), a lane per writing component with one dot per write on a time axis, a sentence for the
// current write, and the Deployment, its ReplicaSets and their Pods as they stood after that write. The build
// renders the finished figure at the last write of the phase; client.ts redraws on input.

import { esc, num } from "../../shared/format";
import { STEPS } from "./data";
import { lane, phaseRange, replay, STAGE_TEXT, WRITERS, type Phase, type Snapshot, type Step } from "./model";

export interface Props {
  preset?: string;
  caption?: string;
}

export interface State {
  phase: Phase;
  /** index into the phase's writes, 0-based */
  at: number;
}

const SNAPS = replay(STEPS);

export function range(phase: Phase): [number, number] {
  return phaseRange(STEPS, phase);
}

export function stateFrom(props: Props): State {
  const phase: Phase = props.preset === "rollout" ? "rollout" : "create";
  const [from, to] = range(phase);
  return { phase, at: to - from - 1 };
}

const LABEL: Record<string, string> = {
  kubectl: "kubectl",
  "deployment-controller": "Deployment ctrl",
  "replicaset-controller": "ReplicaSet ctrl",
  scheduler: "scheduler",
  kubelet: "kubelet",
};
const KIND_CLASS: Record<string, string> = { Deployment: "rr-k-d", ReplicaSet: "rr-k-rs", Pod: "rr-k-pod" };

function tickStep(tmax: number): number {
  for (const s of [50, 100, 200, 250, 500, 1000, 2000]) if (tmax / s <= 6) return s;
  return 5000;
}

export function lanesHtml(phase: Phase, i: number): string {
  const [from, to] = range(phase);
  const steps = STEPS.slice(from, to);
  const W = 640;
  const L = 128;
  const R = 10;
  const top = 8;
  const lh = 24;
  const H = top + WRITERS.length * lh;
  const tmax = Math.max(1, steps[steps.length - 1].t_ms);
  const x = (t: number) => L + (t / tmax) * (W - L - R);
  const y = (w: string) => top + lane(w) * lh + lh / 2;
  const step = tickStep(tmax);
  let ticks = "";
  for (let t = 0; t <= tmax + 1e-9; t += step) {
    const tx = x(t).toFixed(1);
    ticks += `<line class="rr-grid" x1="${tx}" x2="${tx}" y1="${top}" y2="${H}"/><text class="rr-tick" x="${tx}" y="${H + 14}" text-anchor="middle">${t >= 1000 ? `${num(t / 1000, t % 1000 ? 1 : 0)} s` : `${t} ms`}</text>`;
  }
  const lanes = WRITERS.map(
    (w, k) =>
      `<line class="rr-lane" x1="${L}" x2="${W - R}" y1="${(top + k * lh + lh / 2).toFixed(1)}" y2="${(top + k * lh + lh / 2).toFixed(1)}"/><text class="rr-lname" x="${L - 8}" y="${(top + k * lh + lh / 2 + 4).toFixed(1)}" text-anchor="end">${LABEL[w]}</text>`,
  ).join("");
  const dots = steps
    .map((s, k) => {
      const cls = `rr-dot ${KIND_CLASS[s.kind]}${k > i ? " rr-future" : ""}`;
      return `<circle class="${cls}" cx="${x(s.t_ms).toFixed(1)}" cy="${y(s.writer).toFixed(1)}" r="4.2"><title>${esc(`${k + 1}. +${num(s.t_ms, 1)} ms ${LABEL[s.writer] ?? s.writer}: ${s.kind} ${s.name}, ${s.op}`)}</title></circle>`;
    })
    .join("");
  const cur = steps[i];
  const ring = `<circle class="rr-cur" cx="${x(cur.t_ms).toFixed(1)}" cy="${y(cur.writer).toFixed(1)}" r="8"/>`;
  return `<svg class="rr-svg" viewBox="0 0 ${W} ${H + 20}" role="img" aria-label="${esc(`${steps.length} writes over ${num(tmax, 0)} ms; write ${i + 1} by ${LABEL[cur.writer] ?? cur.writer}`)}">${ticks}${lanes}${dots}${ring}</svg>`;
}

function kindName(s: Step): string {
  return s.kind === "Deployment" ? `Deployment ${s.name}` : s.kind === "ReplicaSet" ? `ReplicaSet web-${s.name}` : `Pod web-${s.name}`;
}

export function statusHtml(phase: Phase, i: number): string {
  const [from, to] = range(phase);
  const s = STEPS[from + i];
  const who = LABEL[s.writer] ?? s.writer;
  const op = s.op === "status" ? "status" : s.op;
  return `<p><span class="rr-idx">Write ${i + 1} of ${to - from}, +${num(s.t_ms, 1)} ms, resourceVersion ${s.rv}</span> <strong>${esc(who.replace(" ctrl", " controller"))}</strong> → ${esc(kindName(s))} (${esc(op)}): ${esc(s.change)}</p>`;
}

function podChip(p: Snapshot["pods"][number], hit: boolean): string {
  const short = p.name.slice(p.name.lastIndexOf("-") + 1);
  return `<span class="rr-pod rr-s-${p.stage}${hit ? " rr-hit" : ""}" title="${esc(`Pod web-${p.name}: ${STAGE_TEXT[p.stage]}`)}">${esc(short)}</span>`;
}

export function boardHtml(phase: Phase, i: number): string {
  const [from] = range(phase);
  const sn = SNAPS[from + i];
  const s = sn.step;
  const d = sn.deployment;
  const dep = d
    ? `<div class="rr-obj rr-dep${s.kind === "Deployment" ? " rr-hit" : ""}"><span class="rr-oname">Deployment web</span><span class="rr-ofacts">generation ${d.gen}, observed ${d.og} · replicas ${d.replicas} · updated ${d.updated} · ready ${d.ready} · available ${d.available}${d.terminating ? ` · terminating ${d.terminating}` : ""}</span></div>`
    : "";
  const rss = sn.rs
    .map((r) => {
      const pods = sn.pods.filter((p) => p.hash === r.hash);
      const hitRs = s.kind === "ReplicaSet" && s.name === r.name;
      const chips = pods.map((p) => podChip(p, s.kind === "Pod" && s.name === p.name)).join("") || `<span class="rr-none">no pods</span>`;
      return `<div class="rr-obj rr-rs${hitRs ? " rr-hit" : ""}"><span class="rr-oname">ReplicaSet web-${esc(r.name)}<span class="rr-rev">revision ${esc(r.rev ?? "-")}</span></span><span class="rr-ofacts">spec.replicas ${r.spec} · status ${r.replicas} · ready ${r.ready}${r.terminating ? ` · terminating ${r.terminating}` : ""}</span><span class="rr-pods">${chips}</span></div>`;
    })
    .join("");
  const gonePod = s.kind === "Pod" && s.gone ? `<p class="rr-gone">Pod web-${esc(s.name)} removed from etcd.</p>` : "";
  return dep + rss + gonePod;
}

export function bodyHtml(st: State): { lanes: string; status: string; board: string; i: number; n: number } {
  const [from, to] = range(st.phase);
  const n = to - from;
  const i = Math.max(0, Math.min(n - 1, st.at));
  return { lanes: lanesHtml(st.phase, i), status: statusHtml(st.phase, i), board: boardHtml(st.phase, i), i, n };
}

const LEGEND = `<div class="rr-legend" aria-hidden="true"><span class="rr-key rr-k-d"></span>Deployment <span class="rr-key rr-k-rs"></span>ReplicaSet <span class="rr-key rr-k-pod"></span>Pod
<span class="rr-sep"></span>${(["pending", "bound", "creating", "sandbox", "ready", "deleting", "stopped"] as const)
  .map((k) => `<span class="rr-pod rr-s-${k} rr-mini"></span>${STAGE_TEXT[k]}`)
  .join(" ")}</div>`;

export function render(props: Props): string {
  const st = stateFrom(props);
  const b = bodyHtml(st);
  return `<figure class="rr" data-state="${esc(JSON.stringify(st))}">
<div class="rr-controls" data-part="controls"><button type="button" name="prev" aria-label="Previous write" disabled>&#8249;</button><label class="rr-slider"><span>Write <output name="at">${b.i + 1}</output> of ${b.n}</span><input type="range" name="at" min="1" max="${b.n}" step="1" value="${b.i + 1}" disabled></label><button type="button" name="next" aria-label="Next write" disabled>&#8250;</button><button type="button" name="first" disabled>First</button><button type="button" name="last" disabled>Last</button></div>
<div class="rr-lanes" data-part="lanes">${b.lanes}</div>
<div class="rr-status" data-part="status" aria-live="polite">${b.status}</div>
<div class="rr-board" data-part="board">${b.board}</div>
${LEGEND}
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}
