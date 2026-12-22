// Markup for the eviction-ranking figure: one column per pod with its
// request, limit and draggable usage, and beside them the kubelet's eviction
// order and the kernel's OOM-kill order. The build renders the starting pods,
// so the page shows a finished figure before any script runs; client.ts
// redraws the same parts from these functions.

import { esc } from "../../shared/format";
import { available, ceiling, kernelOrder, kubeletOrder, NODE, oomScore, oomScoreAdj, PODS, qos, type Pod } from "./model";

export const W = 380;
export const H = 270;
export const TOP = 22;
export const BOTTOM = 206;
const LEFT = 40;
const STEP = 68;
const COL_W = 40;
export const Y_MAX = 2048;

export const yOf = (mib: number): number => BOTTOM - (Math.min(mib, Y_MAX) / Y_MAX) * (BOTTOM - TOP);
export const mibOf = (y: number): number => ((BOTTOM - y) / (BOTTOM - TOP)) * Y_MAX;
const xOf = (i: number): number => LEFT + 10 + i * STEP;

const QOS_SHORT = { Guaranteed: "Guaranteed", Burstable: "Burstable", BestEffort: "BestEffort" } as const;
const mi = (n: number): string => `${Math.round(n)} Mi`;
const signed = (n: number): string => (n < 0 ? `−${Math.abs(n)}` : `${n}`);

export function svg(pods: Pod[]): string {
  const parts: string[] = [];
  for (let v = 0; v <= Y_MAX; v += 512) {
    const y = yOf(v);
    parts.push(`<line class="evr-grid" x1="${LEFT}" x2="${W - 4}" y1="${y}" y2="${y}"/>`, `<text class="evr-tick" x="${LEFT - 5}" y="${y + 3.5}" text-anchor="end">${v}</text>`);
  }
  parts.push(`<text class="evr-tick" x="${LEFT - 5}" y="${TOP - 10}" text-anchor="end">MiB</text>`);
  const k = kubeletOrder(pods);
  const firstK = k[0];
  const firstO = kernelOrder(pods, NODE.capacity)[0];
  pods.forEach((p, i) => {
    const x = xOf(i);
    const q = qos(p);
    const over = p.usage > p.request;
    const yu = yOf(p.usage);
    const label = `${p.name}, ${q}: usage ${mi(p.usage)}, request ${p.request ? mi(p.request) : "none"}, limit ${p.limit ? mi(p.limit) : "none"}`;
    parts.push(`<g class="evr-pod${firstK === i ? " evr-kfirst" : ""}${firstO === i ? " evr-ofirst" : ""}" data-i="${i}">`);
    if (p.limit) {
      parts.push(`<rect class="evr-room" x="${x}" y="${yOf(p.limit)}" width="${COL_W}" height="${BOTTOM - yOf(p.limit)}"/>`);
    } else {
      parts.push(`<rect class="evr-room evr-open" x="${x}" y="${TOP}" width="${COL_W}" height="${BOTTOM - TOP}"/>`);
    }
    parts.push(
      `<g class="evr-bar" tabindex="0" role="slider" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="${ceiling(p, Y_MAX)}" aria-valuenow="${Math.round(p.usage)}" aria-valuetext="${esc(mi(p.usage))}" aria-label="${esc(label)}" data-i="${i}">` +
        `<rect class="evr-hit" x="${x - 6}" y="${TOP - 6}" width="${COL_W + 12}" height="${BOTTOM - TOP + 6}"/>` +
        `<rect class="evr-use${over ? " evr-over" : ""}" x="${x + 4}" y="${yu}" width="${COL_W - 8}" height="${BOTTOM - yu}"/>` +
        `<rect class="evr-grip" x="${x + 2}" y="${yu - 4}" width="${COL_W - 4}" height="8" rx="3"/>` +
        `</g>`,
    );
    if (firstK === i) parts.push(`<text class="evr-first evr-first-k" x="${x + COL_W / 2}" y="${TOP + 2}" text-anchor="middle">evicted 1st</text>`);
    if (firstO === i) parts.push(`<text class="evr-first evr-first-o" x="${x + COL_W / 2}" y="${TOP + 16}" text-anchor="middle">killed 1st</text>`);
    if (p.limit) parts.push(`<line class="evr-limit" x1="${x - 3}" x2="${x + COL_W + 3}" y1="${yOf(p.limit)}" y2="${yOf(p.limit)}"/>`);
    if (p.request) parts.push(`<line class="evr-req" x1="${x - 5}" x2="${x + COL_W + 5}" y1="${yOf(p.request)}" y2="${yOf(p.request)}"/>`);
    parts.push(
      `<text class="evr-name" x="${x + COL_W / 2}" y="${BOTTOM + 16}" text-anchor="middle">${esc(p.name)}</text>`,
      `<text class="evr-qos" x="${x + COL_W / 2}" y="${BOTTOM + 30}" text-anchor="middle">${QOS_SHORT[q]}</text>`,
      `<g class="evr-prio" tabindex="0" role="button" data-i="${i}" aria-label="${esc(`${p.name} priority ${p.priority}; press to change`)}">` +
        `<rect x="${x - 8}" y="${BOTTOM + 37}" width="${COL_W + 16}" height="20" rx="10"/>` +
        `<text x="${x + COL_W / 2}" y="${BOTTOM + 51}" text-anchor="middle">prio ${p.priority >= 100000 ? `${p.priority / 1000}k` : p.priority}</text>` +
        `</g>`,
      `</g>`,
    );
  });
  return `<svg class="evr-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Pods' memory: drag a usage bar, or focus it and use the arrow keys">${parts.join("")}</svg>`;
}

export function lists(pods: Pod[]): { kubelet: string; kernel: string } {
  const k = kubeletOrder(pods);
  const o = kernelOrder(pods, NODE.capacity);
  const kubelet = k
    .map((i) => {
      const p = pods[i];
      const x = Math.round(p.usage - p.request);
      const why = p.usage > p.request ? `${signed(x)} Mi over request` : `${signed(x)} Mi, within request`;
      return `<li><span class="evr-lname">${esc(p.name)}</span><span class="evr-why">${why}, prio ${p.priority}</span></li>`;
    })
    .join("");
  const kernel = o
    .map((i) => {
      const p = pods[i];
      return `<li><span class="evr-lname">${esc(p.name)}</span><span class="evr-why">badness ${signed(oomScore(p, NODE.capacity))} (adj ${signed(oomScoreAdj(p, NODE.capacity))})</span></li>`;
    })
    .join("");
  return { kubelet, kernel };
}

export function summary(pods: Pod[]): string {
  const k = kubeletOrder(pods)[0];
  const o = kernelOrder(pods, NODE.capacity)[0];
  const avail = available(pods);
  const state =
    avail <= 0
      ? `The node is out of memory: the OOM killer kills ${pods[o].name} at the next allocation, before the kubelet's next check.`
      : avail < NODE.threshold
      ? `memory.available is ${mi(avail)}, below the ${mi(NODE.threshold)} threshold, so the kubelet evicts ${pods[k].name} now.`
      : `memory.available is ${mi(avail)}; the kubelet evicts once it drops below ${mi(NODE.threshold)}.`;
  const differ = k === o ? `Both would take ${pods[k].name} first.` : `The kubelet would evict ${pods[k].name} first; the OOM killer would kill ${pods[o].name} first.`;
  return `${differ} ${state}`;
}

export function render(): string {
  const pods = PODS.map((p) => ({ ...p }));
  const l = lists(pods);
  return (
    `<figure class="eviction-ranking">` +
    `<div class="evr-body">` +
    `<div class="evr-plot" data-part="plot">${svg(pods)}</div>` +
    `<div class="evr-orders">` +
    `<div class="evr-order evr-k"><p class="evr-otitle">Kubelet eviction order</p><ol data-part="kubelet">${l.kubelet}</ol></div>` +
    `<div class="evr-order evr-o"><p class="evr-otitle">Kernel OOM-kill order</p><ol data-part="kernel">${l.kernel}</ol></div>` +
    `</div></div>` +
    `<p class="evr-summary" data-part="summary" aria-live="polite">${esc(summary(pods))}</p>` +
    `<div class="evr-actions"><button type="button" name="reset" disabled>Reset usage</button></div>` +
    `<figcaption>Simulation of a 4 GiB node with ${NODE.system} MiB used outside the pods. Drag a pod's usage bar (blue line: request, dashed: limit; orange above the request) or click its priority. ` +
    `The kubelet ranks with rankMemoryPressure from v1.38.0. The kernel ranks by oom_badness, shown in thousandths of node memory: the pod's resident share plus the oom_score_adj the kubelet set, one process per pod.</figcaption>` +
    `</figure>`
  );
}
