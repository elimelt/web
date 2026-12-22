// Markup for the SchedulePod figures, all computed by model.ts (the
// kube-scheduler v1.38.0 Filter and Score plugins) on the recorded
// eight-node cluster:
//
//   <SchedulePod />                                  an editable incoming pod,
//       scheduled onto the cluster as it stood before the recorded sequence;
//       one row per node with its filter verdict or stacked plugin scores,
//       sorted by total;
//   <SchedulePod pod="zonec-1" strategy="MostAllocated" />   a static score
//       table for one pod of the recorded sequence, at the cluster state the
//       real scheduler saw, with the node it bound the pod to;
//   <SchedulePod view="sequence" />                  a static table of where
//       the real scheduler placed each recorded pod under both strategies.

import { esc, num } from "../../shared/format";
import { SCENARIO } from "./data";
import { assignedBefore, schedule, SCORERS, step, type Decision, type NodeResult, type PodSpec, type ScorerName, type Strategy } from "./model";

export interface Props {
  /** A pod of the recorded sequence: render its static score table. */
  pod?: string;
  /** LeastAllocated (default) or MostAllocated, for a pod's table and the editor's first state. */
  strategy?: string;
  /** "sequence": the static table of recorded placements. */
  view?: string;
  caption?: string;
}

export const STRATEGIES: Strategy[] = ["LeastAllocated", "MostAllocated"];

export const SHORT: Record<ScorerName, string> = {
  TaintToleration: "Taint",
  NodeAffinity: "Affinity",
  NodeResourcesFit: "Fit",
  NodeResourcesBalancedAllocation: "Balanced",
  ImageLocality: "Image",
};
const KEY: Record<ScorerName, string> = {
  TaintToleration: "tt",
  NodeAffinity: "na",
  NodeResourcesFit: "fit",
  NodeResourcesBalancedAllocation: "bal",
  ImageLocality: "img",
};
const MAX_TOTAL = SCORERS.reduce((a, s) => a + 100 * s.weight, 0); // 800

const strategyFrom = (v: unknown): Strategy => (v === "MostAllocated" ? "MostAllocated" : "LeastAllocated");
const cores = (m: number) => num(m / 1000, m % 1000 === 0 ? 0 : 1);
const gib = (b: number) => num(b / 1024 ** 3, b % 1024 ** 3 === 0 ? 0 : 1);

// ---- the editable pod ----------------------------------------------------------

/** The editor's fields. cpu and mem are null when the request is unset. */
export interface Spec {
  cpu: number | null; // millicores
  mem: number | null; // MiB
  image: string; // "" for the default tools image
  spot: boolean; // tolerate spot=true:PreferNoSchedule
  gpu: boolean; // tolerate dedicated=gpu:NoSchedule
  zone: "" | "a" | "b" | "c"; // preferred zone, or none
  weight: number; // 1..100
  strategy: Strategy;
}

/** The first pod of the recorded sequence, web-1. */
export const DEFAULT_SPEC: Spec = { cpu: 500, mem: 1024, image: "", spot: false, gpu: false, zone: "", weight: 80, strategy: "LeastAllocated" };

export const IMAGES: [string, string][] = [
  ["", "lab.local/tools:v1 (on no node)"],
  ["lab.local/ml:v1", "lab.local/ml:v1 (800 MB, on medium-a and large-b)"],
];

/** The PodSpec the fields describe. */
export function editPod(s: Spec): PodSpec {
  const pod: PodSpec = { name: "pod", cpuMilli: s.cpu, memMi: s.mem };
  if (s.image) pod.image = s.image;
  const tol: NonNullable<PodSpec["tolerations"]> = [];
  if (s.spot) tol.push({ key: "spot", operator: "Exists", effect: "PreferNoSchedule" });
  if (s.gpu) tol.push({ key: "dedicated", operator: "Equal", value: "gpu", effect: "NoSchedule" });
  if (tol.length) pod.tolerations = tol;
  if (s.zone) {
    const weight = Math.min(100, Math.max(1, Math.round(s.weight)));
    pod.affinity = { nodeAffinity: { preferredDuringSchedulingIgnoredDuringExecution: [{ weight, preference: { matchExpressions: [{ key: "topology.kubernetes.io/zone", operator: "In", values: [`zone-${s.zone}`] }] } }] } };
  }
  return pod;
}

/** Schedules the edited pod onto the cluster as it stood before the recorded sequence. */
export function decide(s: Spec): Decision {
  return schedule(editPod(s), SCENARIO.nodes, assignedBefore(SCENARIO, s.strategy, 0), s.strategy);
}

const sameSpec = (a: Spec, b: Spec) => JSON.stringify({ ...a, strategy: "" }) === JSON.stringify({ ...b, strategy: "" });

/** Feasible nodes by total, highest first (ties in node order), then the rejected nodes in node order. */
export function sorted(d: Decision): NodeResult[] {
  const idx = (r: NodeResult) => d.results.indexOf(r);
  const ok = d.results.filter((r) => !r.rejected).sort((a, b) => (b.total ?? 0) - (a.total ?? 0) || idx(a) - idx(b));
  return [...ok, ...d.results.filter((r) => r.rejected)];
}

function nodeMeta(r: NodeResult): string {
  const n = r.node;
  const taints = n.taints.length ? ` · taint ${n.taints.map((t) => `${t.key}:${t.effect}`).join(", ")}` : "";
  return `${n.cpu} CPU · ${n.memGi} GiB · zone-${n.zone}${taints}${n.unschedulable ? " · cordoned" : ""}`;
}

function rowHtml(r: NodeResult, d: Decision): string {
  const n = r.node;
  const win = d.winners.includes(n.name) && !r.rejected;
  const cls = ["spd-row", r.rejected ? "spd-out" : "", win ? "spd-win" : ""].filter(Boolean).join(" ");
  const use = `requested ${cores(r.use.requested.cpu)}/${n.cpu} CPU, ${gib(r.use.requested.mem)}/${n.memGi} GiB`;
  let body: string;
  if (r.rejected) {
    body = `<div class="spd-verdict"><b>${esc(r.rejected.plugin)}</b> removes it: ${esc(r.rejected.reason)}</div>`;
  } else if (r.total === null) {
    body = `<div class="spd-verdict">passes Filter; the only feasible node, so Score does not run</div>`;
  } else {
    const present = SCORERS.filter((s) => r.scores[s.name] !== undefined);
    const segs = present
      .map((s) => {
        const v = r.scores[s.name] as number;
        return v > 0 ? `<i class="spd-seg spd-${KEY[s.name]}" style="width:${((100 * v) / MAX_TOTAL).toFixed(2)}%"></i>` : "";
      })
      .join("");
    const parts = present.map((s) => `${SHORT[s.name]} ${r.scores[s.name]}`).join(" + ");
    body = `<div class="spd-bar" role="img" aria-label="${esc(parts)}">${segs}</div><div class="spd-parts">${esc(parts)}</div>`;
  }
  const total = r.total === null ? "" : `<span class="spd-total">${r.total}</span>`;
  return `<div class="${cls}" data-node="${esc(n.name)}"><div class="spd-node"><b>${esc(n.name)}</b><span>${esc(nodeMeta(r))}</span><span>${esc(use)}</span></div><div class="spd-body">${body}</div><div class="spd-end">${total}${win ? `<span class="spd-mark">top</span>` : ""}</div></div>`;
}

export function rowsHtml(s: Spec): string {
  const d = decide(s);
  return sorted(d).map((r) => rowHtml(r, d)).join("");
}

export function readoutHtml(s: Spec): string {
  const d = decide(s);
  const nf = d.feasible.length;
  let text: string;
  if (nf === 0) text = `No node passes Filter, and with no lower-priority pods to preempt the pod would stay pending.`;
  else if (d.scoringSkipped) text = `Only <b>${esc(d.feasible[0])}</b> passes Filter, so Score does not run and the pod is bound there.`;
  else if (d.winners.length > 1)
    text = `${nf} of ${d.results.length} nodes pass Filter. ${d.winners.map((w) => `<b>${esc(w)}</b>`).join(" and ")} tie at ${d.best}; without extenders the scheduler takes whichever its score heap returns first.`;
  else text = `${nf} of ${d.results.length} nodes pass Filter. The top total is ${d.best}, on <b>${esc(d.winners[0])}</b>.`;
  if (sameSpec(s, DEFAULT_SPEC)) {
    const bound = SCENARIO.placed[s.strategy][0];
    text += ` These are the requests of ${esc(SCENARIO.sequence[0].name)}, the first pod of the recorded run, which the real scheduler bound to <b>${esc(bound ?? "no node")}</b>.`;
  }
  return text;
}

const legendHtml = () =>
  `<div class="spd-legend">${SCORERS.map((sc) => `<span><i class="spd-key spd-${KEY[sc.name]}"></i>${esc(sc.name)} ×${sc.weight}</span>`).join("")}</div>`;

function editorHtml(props: Props): string {
  const s: Spec = { ...DEFAULT_SPEC, strategy: strategyFrom(props.strategy) };
  const opt = (v: string, label: string, on: boolean) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  const caption =
    props.caption ??
    `kube-scheduler v1.38.0's Filter and Score plugins, recomputed in the page for the pod described by the fields, on the recorded eight-node cluster with its four pre-bound pods. Each row is a node: the first filter that rejects it, or its weighted plugin scores (bar scale 0 to 800), sorted by total. VolumeBinding and DynamicResources score 0 for such a pod, and PodTopologySpread and InterPodAffinity skip it.`;
  return `<figure class="spd spd-edit" data-spec="${esc(JSON.stringify(s))}">
<form class="spd-pod" aria-label="Incoming pod">
<label><span class="spd-k">CPU request</span><span class="spd-v"><input type="number" name="cpu" min="0" max="20000" step="100" value="${s.cpu}" placeholder="unset" disabled> m</span></label>
<label><span class="spd-k">memory request</span><span class="spd-v"><input type="number" name="mem" min="0" max="80000" step="256" value="${s.mem}" placeholder="unset" disabled> MiB</span></label>
<label><span class="spd-k">image</span><span class="spd-v"><select name="image" disabled>${IMAGES.map(([v, l]) => opt(v, l, v === s.image)).join("")}</select></span></label>
<label><span class="spd-k">preferred zone</span><span class="spd-v"><select name="zone" disabled>${opt("", "none", s.zone === "")}${["a", "b", "c"].map((z) => opt(z, `zone-${z}`, s.zone === z)).join("")}</select> weight <input type="number" name="weight" min="1" max="100" step="1" value="${s.weight}" disabled></span></label>
<label class="spd-check"><input type="checkbox" name="spot"${s.spot ? " checked" : ""} disabled><span>tolerates <code>spot=true:PreferNoSchedule</code></span></label>
<label class="spd-check"><input type="checkbox" name="gpu"${s.gpu ? " checked" : ""} disabled><span>tolerates <code>dedicated=gpu:NoSchedule</code></span></label>
<label class="spd-profile"><span class="spd-k">NodeResourcesFit</span><span class="spd-v"><select name="strategy" disabled>${STRATEGIES.map((t) => opt(t, t, t === s.strategy)).join("")}</select></span></label>
</form>
<p class="spd-readout" data-part="readout" aria-live="polite">${readoutHtml(s)}</p>
<div class="spd-rows" data-part="rows">${rowsHtml(s)}</div>
${legendHtml()}
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

// ---- static score table for one recorded pod -----------------------------------

export function podLabel(pod: PodSpec): string {
  if (pod.cpuMilli === null && pod.memMi === null) return "no requests (BestEffort)";
  const mem = pod.memMi === null ? "no memory request" : `${num(pod.memMi / 1024, pod.memMi % 1024 === 0 ? 0 : 1)} GiB`;
  return `${pod.cpuMilli === null ? "no CPU request" : `${cores(pod.cpuMilli)} CPU`}, ${mem}`;
}

export function podDetail(pod: PodSpec): string[] {
  const bits: string[] = [];
  for (const t of pod.tolerations ?? []) bits.push(`tolerates ${t.key}${t.operator === "Exists" ? "" : `=${t.value}`}:${t.effect}`);
  for (const [k, v] of Object.entries(pod.nodeSelector ?? {})) bits.push(`nodeSelector ${k}=${v}`);
  for (const term of pod.affinity?.nodeAffinity.preferredDuringSchedulingIgnoredDuringExecution ?? [])
    for (const e of term.preference.matchExpressions) bits.push(`prefers ${e.key}=${e.values.join(",")} (weight ${term.weight})`);
  if (pod.image) bits.push(`image ${pod.image}`);
  return bits;
}

export function tableHtml(name: string, strategy: Strategy): string {
  const k = SCENARIO.sequence.findIndex((p) => p.name === name);
  const pod = SCENARIO.sequence[k];
  const d = step(SCENARIO, strategy, k);
  const bound = SCENARIO.placed[strategy][k];
  const cols = SCORERS.filter((s) => d.results.some((r) => r.scores[s.name] !== undefined));
  const span = cols.length ? cols.length + 1 : 1;
  const head = cols.length
    ? `<tr><th>Node</th>${cols.map((s) => `<th class="spd-num">${SHORT[s.name]} ×${s.weight}</th>`).join("")}<th class="spd-num">Total</th></tr>`
    : `<tr><th>Node</th><th>First filter that rejects it</th></tr>`;
  const rows = sorted(d).map((r) => {
    const mark = r.node.name === bound ? ` <span class="spd-mark">bound</span>` : "";
    const node = `<td class="spd-tnode"><b>${esc(r.node.name)}</b>${mark}</td>`;
    if (r.rejected) return `<tr class="spd-out">${node}<td colspan="${span}">${esc(r.rejected.plugin)}: ${esc(r.rejected.reason)}</td></tr>`;
    if (r.total === null) return `<tr>${node}<td colspan="${span}">only feasible node; Score does not run</td></tr>`;
    const win = d.winners.includes(r.node.name) ? ` class="spd-win"` : "";
    return `<tr${win}>${node}${cols.map((s) => `<td class="spd-num">${r.scores[s.name] ?? ""}</td>`).join("")}<td class="spd-num"><b>${r.total}</b></td></tr>`;
  });
  const detail = podDetail(pod);
  const line = `<b>${esc(pod.name)}</b>: ${esc(podLabel(pod))}${detail.length ? `; ${esc(detail.join("; "))}` : ""}. ${strategy}, pod ${k + 1} of ${SCENARIO.sequence.length}.`;
  return `<p class="spd-podline">${line}</p><div class="spd-scroll"><table class="spd-table"><thead>${head}</thead><tbody>${rows.join("")}</tbody></table></div>`;
}

// ---- static table of recorded placements ---------------------------------------

export function placementSummary(strategy: Strategy): { used: number; top: string; topCount: number } {
  const counts = new Map<string, number>();
  for (const n of SCENARIO.placed[strategy]) if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
  let top = "", topCount = 0;
  for (const [n, c] of counts) if (c > topCount) [top, topCount] = [n, c];
  return { used: counts.size, top, topCount };
}

export function sequenceHtml(): string {
  const rows = SCENARIO.sequence.map((pod, k) => {
    const cells = STRATEGIES.map((s) => {
      const n = SCENARIO.placed[s][k];
      return `<td${n ? "" : ` class="spd-pending"`}>${esc(n ?? "pending")}</td>`;
    }).join("");
    return `<tr><td class="spd-num">${k + 1}</td><td><b>${esc(pod.name)}</b></td><td>${esc(podLabel(pod))}</td>${cells}</tr>`;
  });
  const sums = STRATEGIES.map((s) => placementSummary(s));
  const foot =
    `<tr><td></td><td colspan="2">nodes used</td>${sums.map((x) => `<td>${x.used}</td>`).join("")}</tr>` +
    `<tr><td></td><td colspan="2">most pods on one node</td>${sums.map((x) => `<td>${x.topCount} on ${esc(x.top)}</td>`).join("")}</tr>`;
  return `<div class="spd-scroll"><table class="spd-table spd-seq"><thead><tr><th class="spd-num">#</th><th>Pod</th><th>Requests</th>${STRATEGIES.map((s) => `<th>${s}</th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody><tfoot>${foot}</tfoot></table></div>`;
}

// ---- entry ---------------------------------------------------------------------

export function render(props: Props): string {
  if (props.view === "sequence") {
    const caption = props.caption ?? `Where kube-scheduler v1.38.0 bound each pod of the recorded sequence, created one at a time onto the eight-node cluster, under each NodeResourcesFit strategy.`;
    return `<figure class="spd spd-static">${sequenceHtml()}<figcaption>${esc(caption)}</figcaption></figure>`;
  }
  if (props.pod && SCENARIO.sequence.some((p) => p.name === props.pod)) {
    const k = SCENARIO.sequence.findIndex((p) => p.name === props.pod);
    const scored = step(SCENARIO, strategyFrom(props.strategy), k).feasible.length > 1;
    const caption =
      props.caption ??
      (scored
        ? `Filter and Score for one pod of the recorded sequence, recomputed from the kube-scheduler v1.38.0 plugins at the cluster state the real scheduler saw, including its earlier placements; the scores equal the ones it logged. Weighted plugin scores per node, sorted by total; "bound" marks where the real scheduler bound the pod.`
        : `Filter for one pod of the recorded sequence, recomputed from the kube-scheduler v1.38.0 plugins at the cluster state the real scheduler saw, including its earlier placements: the first filter that rejects each node.`);
    return `<figure class="spd spd-static">${tableHtml(props.pod, strategyFrom(props.strategy))}<figcaption>${esc(caption)}</figcaption></figure>`;
  }
  return editorHtml(props);
}
