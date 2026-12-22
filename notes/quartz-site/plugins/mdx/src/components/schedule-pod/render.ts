// Markup for the SchedulePod figure: one pod of a recorded sequence, the eight nodes of the
// fixture cluster, which filter removes each node, each plugin's weighted score on the nodes that
// remain, the top total, and the node the real kube-scheduler v1.38.0 bound the pod to.

import { esc, num } from "../../shared/format";
import { SCENARIO } from "./data";
import { SCORERS, step, type Decision, type PodSpec, type ScorerName, type Strategy } from "./model";

export interface Props {
  /** spread | binpack | taint | image | unschedulable */
  preset?: string;
  caption?: string;
}

export interface FigState {
  strategy: Strategy;
  k: number;
}

export const PRESETS: Record<string, FigState> = {
  spread: { strategy: "LeastAllocated", k: 0 },
  binpack: { strategy: "MostAllocated", k: 0 },
  taint: { strategy: "MostAllocated", k: 10 },
  image: { strategy: "LeastAllocated", k: 7 },
  unschedulable: { strategy: "LeastAllocated", k: 12 },
};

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

export function stateFrom(props: Props): FigState {
  const p = props.preset && props.preset in PRESETS ? PRESETS[props.preset] : PRESETS.spread;
  return { ...p };
}

const cores = (m: number) => num(m / 1000, m % 1000 === 0 ? 0 : 1);
const gib = (b: number) => num(b / 1024 ** 3, b % 1024 ** 3 === 0 ? 0 : 1);

export function podLabel(pod: PodSpec): string {
  if (pod.cpuMilli === null) return `${pod.name}: no requests (BestEffort)`;
  return `${pod.name}: ${cores(pod.cpuMilli)} CPU, ${num((pod.memMi as number) / 1024, pod.memMi! % 1024 === 0 ? 0 : 1)} GiB`;
}

export function podDetail(pod: PodSpec): string {
  const bits: string[] = [];
  for (const t of pod.tolerations ?? []) bits.push(`tolerates ${t.key}${t.operator === "Exists" ? "" : `=${t.value}`}:${t.effect}`);
  for (const [k, v] of Object.entries(pod.nodeSelector ?? {})) bits.push(`nodeSelector ${k}=${v}`);
  for (const term of pod.affinity?.nodeAffinity.preferredDuringSchedulingIgnoredDuringExecution ?? [])
    for (const e of term.preference.matchExpressions) bits.push(`prefers ${e.key}=${e.values.join(",")} (weight ${term.weight})`);
  if (pod.image) bits.push(`image ${pod.image}`);
  return bits.length ? bits.join("; ") : "no tolerations, selectors or preferences";
}

function rowHtml(r: Decision["results"][number], d: Decision, chosen: string | null): string {
  const n = r.node;
  const win = d.winners.includes(n.name) && !r.rejected;
  const cls = ["spd-row", r.rejected ? "spd-out" : "", win ? "spd-win" : ""].filter(Boolean).join(" ");
  const meta = `${n.cpu} CPU · ${n.memGi} GiB · zone-${n.zone}${n.taints.length ? ` · taint ${n.taints.map((t) => `${t.key}:${t.effect}`).join(", ")}` : ""}${n.unschedulable ? " · cordoned" : ""}`;
  const use = `requested ${cores(r.use.requested.cpu)}/${n.cpu} CPU, ${gib(r.use.requested.mem)}/${n.memGi} GiB`;
  let body: string;
  if (r.rejected) {
    body = `<div class="spd-verdict"><b>${esc(r.rejected.plugin)}</b> removes it: ${esc(r.rejected.reason)}</div>`;
  } else if (r.total === null) {
    body = `<div class="spd-verdict">passes Filter; the only feasible node, so Score does not run</div>`;
  } else {
    const segs = SCORERS.filter((s) => r.scores[s.name] !== undefined).map((s) => {
      const v = r.scores[s.name] as number;
      return v > 0 ? `<i class="spd-seg spd-${KEY[s.name]}" style="width:${((100 * v) / MAX_TOTAL).toFixed(2)}%" title="${esc(`${s.name}: ${v}`)}"></i>` : "";
    }).join("");
    const parts = SCORERS.filter((s) => r.scores[s.name] !== undefined).map((s) => `${SHORT[s.name]} ${r.scores[s.name]}`).join(" + ");
    body = `<div class="spd-bar" title="${esc(parts)}">${segs}</div><div class="spd-parts">${esc(parts)}</div>`;
  }
  const total = r.total === null ? "" : `<span class="spd-total">${r.total}</span>`;
  const mark = chosen === n.name ? `<span class="spd-bound">bound here</span>` : "";
  return `<div class="${cls}"><div class="spd-node"><b>${esc(n.name)}</b><span>${esc(meta)}</span><span>${esc(use)}</span></div><div class="spd-body">${body}</div><div class="spd-end">${total}${mark}</div></div>`;
}

export function rowsHtml(s: FigState): string {
  const d = step(SCENARIO, s.strategy, s.k);
  const chosen = SCENARIO.placed[s.strategy][s.k];
  return d.results.map((r) => rowHtml(r, d, chosen)).join("");
}

export function readoutHtml(s: FigState): string {
  const pod = SCENARIO.sequence[s.k];
  const d = step(SCENARIO, s.strategy, s.k);
  const chosen = SCENARIO.placed[s.strategy][s.k];
  const nf = d.feasible.length;
  if (nf === 0)
    return `No node passes Filter. PostFilter (DefaultPreemption) looks for lower-priority pods to evict, finds none, and the pod waits in the unschedulable set; the real scheduler left <b>${esc(pod.name)}</b> pending.`;
  if (d.scoringSkipped)
    return `Only <b>${esc(d.feasible[0])}</b> passes Filter, so the scheduler skips PreScore and Score and binds there; the real scheduler bound ${esc(pod.name)} to <b>${esc(chosen ?? "nothing")}</b>.`;
  const top = d.winners.length > 1 ? `${d.winners.map(esc).join(" and ")} tie at <b>${d.best}</b>` : `the top total is <b>${d.best}</b> on <b>${esc(d.winners[0])}</b>`;
  const tie = d.winners.length > 1 ? " Without extenders there is no random tiebreak, so the tie goes to whichever node the score heap returns first." : "";
  return `${nf} of ${d.results.length} nodes pass Filter; ${top}. The real scheduler bound ${esc(pod.name)} to <b>${esc(chosen ?? "nothing")}</b>.${tie}`;
}

export function podHtml(s: FigState): string {
  const pod = SCENARIO.sequence[s.k];
  return `<b>${esc(podLabel(pod))}</b> <span>(${esc(podDetail(pod))})</span>`;
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const n = SCENARIO.sequence.length;
  const caption = props.caption ?? `The Filter and Score plugins of kube-scheduler v1.38.0, recomputed for each pod of a recorded sequence on an eight-node cluster. Each row is a node: the first filter that rejects it, or its weighted plugin scores (bar scale 0 to 800). The cluster state before each pod includes the placements the real scheduler made for the earlier pods; "bound here" marks where it bound this one. VolumeBinding and DynamicResources score 0 for these pods, and PodTopologySpread and InterPodAffinity skip them.`;
  const strat = (["LeastAllocated", "MostAllocated"] as Strategy[]).map((t) => `<button type="button" name="strategy-${t}" aria-pressed="${t === s.strategy}" disabled>${t}</button>`).join("");
  const legend = SCORERS.map((sc) => `<span><i class="spd-key spd-${KEY[sc.name]}"></i>${esc(sc.name)} ×${sc.weight}</span>`).join("");
  return `<figure class="spd" data-state="${esc(JSON.stringify(s))}">
<div class="spd-controls">
<span class="spd-group" role="group" aria-label="NodeResourcesFit scoring strategy">${strat}</span>
<span class="spd-step"><button type="button" name="prev" aria-label="previous pod" disabled>‹</button><span data-part="index">pod ${s.k + 1} of ${n}</span><button type="button" name="next" aria-label="next pod" disabled>›</button></span>
</div>
<p class="spd-pod" data-part="pod">${podHtml(s)}</p>
<div class="spd-rows" data-part="rows">${rowsHtml(s)}</div>
<p class="spd-readout" data-part="readout">${readoutHtml(s)}</p>
<div class="spd-legend">${legend}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}
