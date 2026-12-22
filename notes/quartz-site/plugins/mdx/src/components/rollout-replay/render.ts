// Markup for the rollout replay, a static figure built from the recorded writes of one phase (the initial
// create or the rolling update). On one time axis: a lane per writing component with one dot per write,
// then each ReplicaSet's spec.replicas, the number of Ready pods, and a bar per Pod coloured by its stage,
// all derived by replaying the writes in resourceVersion order.

import { esc, num } from "../../shared/format";
import { STEPS } from "./data";
import { lane, phaseRange, STAGE_TEXT, timeline, WRITERS, type Phase, type PodStage, type Seg } from "./model";

export interface Props {
  preset?: string;
  caption?: string;
}

export function phaseOf(props: Props): Phase {
  return props.preset === "rollout" ? "rollout" : "create";
}

const LABEL: Record<string, string> = {
  kubectl: "kubectl",
  "deployment-controller": "Deployment ctrl",
  "replicaset-controller": "ReplicaSet ctrl",
  scheduler: "scheduler",
  kubelet: "kubelet",
};
const KIND_CLASS: Record<string, string> = { Deployment: "rrp-k-d", ReplicaSet: "rrp-k-rs", Pod: "rrp-k-pod" };
const STAGES: PodStage[] = ["pending", "bound", "creating", "sandbox", "ready", "deleting", "stopped"];

function tickStep(tmax: number): number {
  for (const s of [50, 100, 200, 250, 500, 1000, 2000]) if (tmax / s <= 6) return s;
  return 5000;
}

// Two layouts of the same chart: the page-width one, and a narrow one with
// taller rows that a phone draws at about 0.9 scale, so its labels stay
// readable. CSS shows one of them.
interface Geom {
  cls: string;
  W: number;
  L: number;
  R: number;
  lh: number;
  rowH: number;
  dotR: number;
  /** narrowest segment that gets its value written in it */
  valW: number;
}
const WIDE: Geom = { cls: "rrp-wide", W: 640, L: 132, R: 12, lh: 20, rowH: 16, dotR: 4, valW: 9 };
const NARROW: Geom = { cls: "rrp-narrow", W: 360, L: 110, R: 10, lh: 24, rowH: 20, dotR: 4.5, valW: 12 };
const f1 = (v: number) => v.toFixed(1);

/** Bars for a numeric series, with the value written at the start of each segment wide enough for it. */
function numberRow(segs: Seg<number>[], x: (t: number) => number, y: number, h: number, cls: string, minW: number): string {
  return segs
    .map((s) => {
      const a = x(s.t0);
      const w = Math.max(1, x(s.t1) - a);
      const text = w >= minW ? `<text class="rrp-val" x="${f1(a + 3)}" y="${f1(y + h - 3)}">${s.v}</text>` : "";
      return `<rect class="${cls}" x="${f1(a)}" y="${f1(y)}" width="${f1(w)}" height="${h}"><title>${s.v} from +${num(s.t0, 1)} ms</title></rect>${text}`;
    })
    .join("");
}

export function chartHtml(phase: Phase, g: Geom = WIDE): string {
  const { W, L, R, lh, rowH } = g;
  const [from, to] = phaseRange(STEPS, phase);
  const steps = STEPS.slice(from, to);
  const tl = timeline(STEPS, phase);
  const top = 6;
  const lanesH = WRITERS.length * lh;
  const rows: { label: string; cls: string; body: (y: number) => string }[] = [];
  const x = (t: number) => L + (Math.max(0, Math.min(t, tl.end)) / tl.end) * (W - L - R);
  for (const r of tl.rs) {
    rows.push({ label: `ReplicaSet rev ${r.rev ?? "-"}`, cls: "rrp-row-rs", body: (y) => numberRow(r.segs, x, y + 2, rowH - 4, "rrp-spec", g.valW) });
    for (const p of tl.pods.filter((q) => q.hash === r.name)) {
      const short = p.name.slice(p.name.lastIndexOf("-") + 1);
      rows.push({
        label: `pod ${short}`,
        cls: "rrp-row-pod",
        body: (y) =>
          p.segs
            .map((s) => `<rect class="rrp-st rrp-s-${s.v}" x="${f1(x(s.t0))}" y="${f1(y + 3)}" width="${f1(Math.max(1, x(s.t1) - x(s.t0)))}" height="${rowH - 6}"><title>${esc(`Pod web-${p.name}: ${STAGE_TEXT[s.v]}, +${num(s.t0, 1)} to +${num(s.t1, 1)} ms`)}</title></rect>`)
            .join(""),
      });
    }
  }
  rows.push({ label: "Ready pods", cls: "rrp-row-ready", body: (y) => numberRow(tl.ready, x, y + 2, rowH - 4, "rrp-readyn", g.valW) });
  const objTop = top + lanesH + 10;
  const axisY = objTop + rows.length * rowH + 4;
  const H = axisY + 20;
  const step = tickStep(tl.end);
  let ticks = "";
  for (let t = 0; t <= tl.end + 1e-9; t += step) {
    // the narrow layout labels every other tick
    if (g === NARROW && Math.round(t / step) % 2 === 1 && (W - L - R) * (step / tl.end) < 56) continue;
    const tx = f1(x(t));
    ticks += `<line class="rrp-grid" x1="${tx}" x2="${tx}" y1="${top}" y2="${axisY}"/><text class="rrp-tick" x="${tx}" y="${axisY + 14}" text-anchor="middle">${t >= 1000 ? `${num(t / 1000, t % 1000 ? 1 : 0)} s` : `${t} ms`}</text>`;
  }
  const lanes = WRITERS.map((w, k) => {
    const yy = f1(top + k * lh + lh / 2);
    return `<line class="rrp-lane" x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}"/><text class="rrp-lname" x="${L - 8}" y="${f1(top + k * lh + lh / 2 + 4)}" text-anchor="end">${LABEL[w]}</text>`;
  }).join("");
  const dots = steps
    .map((s, k) => {
      const title = `${k + 1}. +${num(s.t_ms, 1)} ms ${LABEL[s.writer] ?? s.writer}: ${s.kind} ${s.name}, ${s.op}: ${s.change}`;
      return `<circle class="rrp-dot ${KIND_CLASS[s.kind]}" cx="${f1(x(s.t_ms))}" cy="${f1(top + lane(s.writer) * lh + lh / 2)}" r="${g.dotR}"><title>${esc(title)}</title></circle>`;
    })
    .join("");
  const objs = rows
    .map((r, k) => {
      const y = objTop + k * rowH;
      return `<g class="${r.cls}"><text class="rrp-lname" x="${L - 8}" y="${f1(y + rowH / 2 + 4)}" text-anchor="end">${esc(r.label)}</text>${r.body(y)}</g>`;
    })
    .join("");
  const sep = `<line class="rrp-sep" x1="8" x2="${W - R}" y1="${f1(objTop - 5)}" y2="${f1(objTop - 5)}"/>`;
  const aria = `${steps.length} writes over ${num(tl.end, 0)} ms by ${WRITERS.length} components, and the state of ${tl.rs.length} ReplicaSet${tl.rs.length > 1 ? "s" : ""} and ${tl.pods.length} pods over the same time`;
  return `<svg class="rrp-svg ${g.cls}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${ticks}${lanes}${sep}${objs}${dots}</svg>`;
}

/** One sentence per phase, computed from the replay: when the Deployment first reported every replica available. */
export function summaryHtml(phase: Phase): string {
  const [from, to] = phaseRange(STEPS, phase);
  const steps = STEPS.slice(from, to);
  const done = steps.find((s) => s.kind === "Deployment" && s.state.og === s.state.gen && s.state.replicas === 3 && s.state.updated === 3 && s.state.available === 3);
  const counts = WRITERS.map((w) => `${LABEL[w].replace(" ctrl", " controller")} ${steps.filter((s) => s.writer === w).length}`).join(", ");
  return `${steps.length} writes: ${esc(counts)}.${done ? ` The Deployment reported three updated and available replicas at +${num(done.t_ms, 1)} ms.` : ""}`;
}

const LEGEND = `<div class="rrp-legend" aria-hidden="true"><span><span class="rrp-key rrp-k-d"></span>Deployment</span><span><span class="rrp-key rrp-k-rs"></span>ReplicaSet</span><span><span class="rrp-key rrp-k-pod"></span>Pod</span>
<span class="rrp-lsep"></span>${STAGES.map((k) => `<span><span class="rrp-skey rrp-s-${k}"></span>${STAGE_TEXT[k]}</span>`).join("")}</div>`;

const CAPTION: Record<Phase, string> = {
  create: "Every write to the Deployment, its ReplicaSet and its Pods during one recorded kubectl apply of 3 replicas (Kubernetes v1.38.0, one node; one of three runs), in resourceVersion order. Top: one dot per write, in the lane of the component that made it, coloured by the object written. Below, on the same time axis and derived by replaying those writes: the ReplicaSet's spec.replicas, the number of Ready pods, and each Pod's stage.",
  rollout: "Every write during one recorded rolling update of the pod template (maxSurge 1, maxUnavailable 0; the same run). Top: one dot per write, in the lane of the component that made it. Below, derived by replaying the writes: each ReplicaSet's spec.replicas, the number of Pods that are Ready and not terminating, and each Pod's stage until its object is removed from etcd.",
};

export function render(props: Props): string {
  const phase = phaseOf(props);
  return `<figure class="rrp">
<div class="rrp-chart">${chartHtml(phase, WIDE)}${chartHtml(phase, NARROW)}</div>
${LEGEND}
<p class="rrp-summary">${summaryHtml(phase)}</p>
<figcaption>${esc(props.caption ?? CAPTION[phase])}</figcaption>
</figure>`;
}
