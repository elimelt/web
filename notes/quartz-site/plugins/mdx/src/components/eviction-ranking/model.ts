// The eviction-ranking figure's model: the two orders in which a node gives
// up pods when memory runs short.
//
// - The kubelet's eviction manager sorts pods with rankMemoryPressure
//   (pkg/kubelet/eviction/helpers.go, v1.38.0): pods whose memory usage
//   exceeds their request first, then lower priority first, then larger
//   usage minus request first.
// - The kernel's global OOM killer picks the process with the highest
//   oom_badness (mm/oom_kill.c): resident pages plus oom_score_adj times
//   totalpages / 1000. The kubelet sets oom_score_adj from the QoS class with
//   GetContainerOOMScoreAdjust (pkg/kubelet/qos/policy.go).
//
// Each pod here has one container with one process, so the container's
// numbers are the pod's. Memory is in MiB; the kernel's arithmetic runs in
// 4 KiB pages. Free of the DOM, so the build, the browser and the tests
// compute the same orders.

export type Qos = "Guaranteed" | "Burstable" | "BestEffort";

export interface Pod {
  name: string;
  /** Memory request and limit in MiB; 0 means unset. */
  request: number;
  limit: number;
  /** Working-set memory in MiB. */
  usage: number;
  priority: number;
}

export const PAGE = 4096;
const MIB = 1024 * 1024;
export const GUARANTEED_ADJ = -997;
export const BESTEFFORT_ADJ = 1000;

/** QoS from memory alone; the figure's pods set CPU the same way as memory. */
export function qos(p: Pod): Qos {
  if (!p.request && !p.limit) return "BestEffort";
  if (p.limit && p.request === p.limit) return "Guaranteed";
  return "Burstable";
}

/** Go's integer division truncates toward zero. */
const div = (a: number, b: number): number => Math.trunc(a / b);

/** GetContainerOOMScoreAdjust for a pod's only container, with node memory capacity in MiB. */
export function oomScoreAdj(p: Pod, capacityMiB: number): number {
  const q = qos(p);
  if (q === "Guaranteed") return GUARANTEED_ADJ;
  if (q === "BestEffort") return BESTEFFORT_ADJ;
  // In bytes, as the kubelet computes it; the product stays below 2^53 for any request a node can hold.
  const adj = 1000 - div(1000 * p.request * MIB, capacityMiB * MIB);
  if (adj < 1000 + GUARANTEED_ADJ) return 1000 + GUARANTEED_ADJ;
  if (adj === BESTEFFORT_ADJ) return adj - 1;
  return adj;
}

/** oom_badness in pages: rss plus adj scaled by totalpages / 1000 (page tables and swap left out). */
export function badness(p: Pod, capacityMiB: number): number {
  const totalpages = (capacityMiB * MIB) / PAGE;
  const rss = Math.round((p.usage * MIB) / PAGE);
  return rss + oomScoreAdj(p, capacityMiB) * div(totalpages, 1000);
}

/** Badness in thousandths of node memory: resident share plus oom_score_adj. */
export function oomScore(p: Pod, capacityMiB: number): number {
  const totalpages = (capacityMiB * MIB) / PAGE;
  return div(badness(p, capacityMiB) * 1000, totalpages);
}

const exceeds = (p: Pod): boolean => p.usage > p.request;

/** rankMemoryPressure's comparison: negative when a is evicted before b. */
export function kubeletCompare(a: Pod, b: Pod): number {
  const ea = exceeds(a);
  const eb = exceeds(b);
  if (ea !== eb) return ea ? -1 : 1;
  if (a.priority !== b.priority) return a.priority < b.priority ? -1 : 1;
  const xa = a.usage - a.request;
  const xb = b.usage - b.request;
  return xa === xb ? 0 : xa > xb ? -1 : 1;
}

/** Indices of pods in the kubelet's eviction order. Ties keep the pods' own order. */
export function kubeletOrder(pods: Pod[]): number[] {
  return pods.map((_, i) => i).sort((i, j) => kubeletCompare(pods[i], pods[j]) || i - j);
}

/** Indices of pods in the order the OOM killer would choose them, highest badness first. */
export function kernelOrder(pods: Pod[], capacityMiB: number): number[] {
  const b = pods.map((p) => badness(p, capacityMiB));
  return pods.map((_, i) => i).sort((i, j) => b[j] - b[i] || i - j);
}

/** The usage a pod can reach: its limit, or the node for a pod with none. */
export const ceiling = (p: Pod, capacityMiB: number): number => (p.limit ? p.limit : capacityMiB);

export interface Node {
  capacity: number;
  /** Memory used outside the pods (system daemons, kubelet, runtime), MiB. */
  system: number;
  /** The hard eviction threshold on memory.available, MiB. */
  threshold: number;
}

export const NODE: Node = { capacity: 4096, system: 400, threshold: 100 };

export const available = (pods: Pod[], node: Node = NODE): number => node.capacity - node.system - pods.reduce((a, p) => a + p.usage, 0);

/** The figure's starting pods: one of each QoS class, two of them at a higher priority. */
export const PODS: Pod[] = [
  { name: "cache", request: 256, limit: 1024, usage: 700, priority: 1000 },
  { name: "web", request: 512, limit: 1024, usage: 600, priority: 0 },
  { name: "db", request: 1024, limit: 1024, usage: 900, priority: 0 },
  { name: "batch", request: 0, limit: 0, usage: 200, priority: 0 },
  { name: "agent", request: 128, limit: 256, usage: 100, priority: 1000 },
];

export const PRIORITIES = [0, 1000, 100000];
