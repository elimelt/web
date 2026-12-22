// Filter and Score for one pod over a small set of nodes, reimplemented from the kube-scheduler
// v1.38.0 plugins that act on pods without volumes, claims, spread constraints or pod affinity:
//   Filter: NodeUnschedulable, TaintToleration, NodeAffinity (nodeSelector), NodeResourcesFit
//   Score:  TaintToleration x3, NodeAffinity x2, NodeResourcesFit x1 (LeastAllocated or
//           MostAllocated), NodeResourcesBalancedAllocation x1, ImageLocality x1
// The integer arithmetic follows the Go source (pkg/scheduler/framework/plugins/...), so the
// totals match the scores the real scheduler logs at -v=10 exactly.

export type Effect = "NoSchedule" | "PreferNoSchedule" | "NoExecute";
export interface Taint { key: string; value?: string; effect: Effect }
export interface Toleration { key?: string; operator?: "Equal" | "Exists"; value?: string; effect?: Effect | "" }

export interface NodeSpec {
  name: string;
  cpu: number;            // cores
  memGi: number;
  zone: string;           // a, b, c -> label topology.kubernetes.io/zone=zone-a
  labels: Record<string, string>;
  taints: Taint[];
  unschedulable: boolean;
  images: [string, number][]; // [name, sizeBytes]
}

export interface PodSpec {
  name: string;
  cpuMilli: number | null; // null: no requests (BestEffort)
  memMi: number | null;
  image?: string;
  tolerations?: Toleration[];
  nodeSelector?: Record<string, string>;
  affinity?: { nodeAffinity: { preferredDuringSchedulingIgnoredDuringExecution: { weight: number; preference: { matchExpressions: { key: string; operator: string; values: string[] }[] } }[] } };
}

export interface Assigned { node: string; cpuMilli: number | null; memBytes: number | null }

export type Strategy = "LeastAllocated" | "MostAllocated";

export const MAX = 100;
const MB = 1024 * 1024;
const GI = 1024 * 1024 * 1024;
const DEFAULT_MILLI_CPU = 100;            // util.DefaultMilliCPURequest
const DEFAULT_MEMORY = 200 * MB;          // util.DefaultMemoryRequest
const MIN_IMAGE = 23 * MB;                // imagelocality minThreshold
const MAX_CONTAINER_IMAGE = 1000 * MB;    // imagelocality maxContainerThreshold

export const FILTERS = ["NodeUnschedulable", "TaintToleration", "NodeAffinity", "NodeResourcesFit"] as const;
export const SCORERS = [
  { name: "TaintToleration", weight: 3 },
  { name: "NodeAffinity", weight: 2 },
  { name: "NodeResourcesFit", weight: 1 },
  { name: "NodeResourcesBalancedAllocation", weight: 1 },
  { name: "ImageLocality", weight: 1 },
] as const;
export type ScorerName = (typeof SCORERS)[number]["name"];

export function nodeLabels(n: NodeSpec): Record<string, string> {
  return { "kubernetes.io/hostname": n.name, "kubernetes.io/os": "linux", "kubernetes.io/arch": "amd64", "topology.kubernetes.io/zone": `zone-${n.zone}`, ...n.labels };
}

// v1helper.TolerationsTolerateTaint for the operators used here.
export function tolerates(t: Toleration, taint: Taint): boolean {
  if (t.effect && t.effect !== taint.effect) return false;
  if (t.key && t.key !== taint.key) return false;
  if (!t.key && t.operator !== "Exists") return false;
  if (t.operator === "Exists") return true;
  return (t.value ?? "") === (taint.value ?? "");
}

const tolerated = (pod: PodSpec, taint: Taint, effects?: (Effect | "")[]) =>
  (pod.tolerations ?? []).filter((t) => !effects || effects.includes(t.effect ?? "")).some((t) => tolerates(t, taint));

/** Requests as the Filter sees them (zero when absent). */
export const podRequest = (p: { cpuMilli: number | null; memBytes: number | null }) => ({ cpu: p.cpuMilli ?? 0, mem: p.memBytes ?? 0 });
/** Requests as LeastAllocated and MostAllocated see them: containers without requests count 100m and 200 MiB. */
export const podNonZero = (p: { cpuMilli: number | null; memBytes: number | null }) => ({ cpu: p.cpuMilli ?? DEFAULT_MILLI_CPU, mem: p.memBytes ?? DEFAULT_MEMORY });

export const asAssigned = (p: PodSpec, node = ""): Assigned => ({ node, cpuMilli: p.cpuMilli, memBytes: p.memMi === null ? null : p.memMi * MB });

export interface NodeUse { requested: { cpu: number; mem: number }; nonZero: { cpu: number; mem: number }; pods: number }

export function usage(node: string, assigned: Assigned[]): NodeUse {
  const u: NodeUse = { requested: { cpu: 0, mem: 0 }, nonZero: { cpu: 0, mem: 0 }, pods: 0 };
  for (const a of assigned) {
    if (a.node !== node) continue;
    const r = podRequest(a), z = podNonZero(a);
    u.requested.cpu += r.cpu; u.requested.mem += r.mem;
    u.nonZero.cpu += z.cpu; u.nonZero.mem += z.mem;
    u.pods++;
  }
  return u;
}

/** First filter that rejects the node, in the real Filter order, or null if it passes. */
export function filterNode(pod: PodSpec, n: NodeSpec, use: NodeUse): { plugin: string; reason: string } | null {
  if (n.unschedulable && !tolerated(pod, { key: "node.kubernetes.io/unschedulable", effect: "NoSchedule" }))
    return { plugin: "NodeUnschedulable", reason: "node is cordoned" };
  for (const taint of n.taints) {
    if (taint.effect === "PreferNoSchedule") continue;
    if (!tolerated(pod, taint)) return { plugin: "TaintToleration", reason: `untolerated taint ${taint.key}=${taint.value ?? ""}:${taint.effect}` };
  }
  const labels = nodeLabels(n);
  for (const [k, v] of Object.entries(pod.nodeSelector ?? {}))
    if (labels[k] !== v) return { plugin: "NodeAffinity", reason: `nodeSelector ${k}=${v} does not match` };
  const req = podRequest(asAssigned(pod));
  if (use.pods >= 110) return { plugin: "NodeResourcesFit", reason: "too many pods" };
  const insufficient: string[] = [];
  if (req.cpu > 0 && req.cpu > n.cpu * 1000 - use.requested.cpu) insufficient.push("cpu");
  if (req.mem > 0 && req.mem > n.memGi * GI - use.requested.mem) insufficient.push("memory");
  if (insufficient.length) return { plugin: "NodeResourcesFit", reason: `insufficient ${insufficient.join(" and ")}` };
  return null;
}

// scaledFraction in noderesources/requested_to_capacity_ratio.go (values here stay far below 2^53/100).
function scaledFraction(part: number, whole: number, max: number): number {
  if (whole <= 0 || part <= 0) return 0;
  if (part >= whole) return max;
  return Math.floor((part * max) / whole);
}

function resourceScore(strategy: Strategy, requested: number, capacity: number): number {
  if (capacity === 0) return 0;
  if (strategy === "LeastAllocated") {
    if (requested > capacity) return 0;
    return scaledFraction(capacity - Math.max(requested, 0), capacity, MAX);
  }
  return scaledFraction(Math.min(requested, capacity), capacity, MAX);
}

/** NodeResourcesFit score: the mean of the CPU and memory scores, both weight 1 (integer division). */
export function fitScore(strategy: Strategy, pod: PodSpec, n: NodeSpec, use: NodeUse): number {
  const z = podNonZero(asAssigned(pod));
  const cpu = resourceScore(strategy, use.nonZero.cpu + z.cpu, n.cpu * 1000);
  const mem = resourceScore(strategy, use.nonZero.mem + z.mem, n.memGi * GI);
  return Math.floor((cpu + mem) / 2);
}

function balance(cpu: number, mem: number, n: NodeSpec): number {
  const f0 = Math.min(1, cpu / (n.cpu * 1000));
  const f1 = Math.min(1, mem / (n.memGi * GI));
  const std = Math.abs((f0 - f1) / 2);
  return Math.trunc((1 - std) * MAX);
}

/** NodeResourcesBalancedAllocation: 50 + (50 + balanceWithPod - balanceWithoutPod) / 2, on actual requests. */
export function balancedScore(pod: PodSpec, n: NodeSpec, use: NodeUse): number {
  const r = podRequest(asAssigned(pod));
  const withPod = balance(use.requested.cpu + r.cpu, use.requested.mem + r.mem, n);
  const without = balance(use.requested.cpu, use.requested.mem, n);
  return MAX / 2 + Math.trunc((MAX / 2 + withPod - without) / 2);
}

export const isBestEffort = (pod: PodSpec) => pod.cpuMilli === null && pod.memMi === null;

const normalizeImage = (name: string) => (/:[^/]+$/.test(name) || name.includes("@") ? name : `${name}:latest`);

/** ImageLocality: the pod's image size on this node, scaled by the fraction of nodes that have it. */
export function imageScore(pod: PodSpec, n: NodeSpec, all: NodeSpec[]): number {
  const image = normalizeImage(pod.image ?? "lab.local/tools:v1");
  let sum = 0;
  const here = n.images.find(([name]) => normalizeImage(name) === image);
  if (here) {
    const numNodes = all.filter((m) => m.images.some(([name]) => normalizeImage(name) === image)).length;
    sum += Math.trunc(here[1] * (numNodes / all.length));
  }
  const maxT = MAX_CONTAINER_IMAGE * 1;
  const clamped = Math.min(Math.max(sum, MIN_IMAGE), maxT);
  return Math.floor((MAX * (clamped - MIN_IMAGE)) / (maxT - MIN_IMAGE));
}

function preferredRaw(pod: PodSpec, n: NodeSpec): number {
  const labels = nodeLabels(n);
  let sum = 0;
  for (const term of pod.affinity?.nodeAffinity.preferredDuringSchedulingIgnoredDuringExecution ?? []) {
    const ok = term.preference.matchExpressions.every((e) => e.operator === "In" && e.values.includes(labels[e.key]));
    if (ok) sum += term.weight;
  }
  return sum;
}

// helper.DefaultNormalizeScore
export function normalize(raw: number[], reverse: boolean): number[] {
  const maxCount = Math.max(0, ...raw);
  if (maxCount === 0) return raw.map(() => (reverse ? MAX : 0));
  return raw.map((s) => {
    const v = Math.floor((MAX * s) / maxCount);
    return reverse ? MAX - v : v;
  });
}

export interface NodeResult {
  node: NodeSpec;
  use: NodeUse;
  rejected: { plugin: string; reason: string } | null;
  /** weighted, normalized score per plugin; a skipped plugin is absent */
  scores: Partial<Record<ScorerName, number>>;
  total: number | null;
}

export interface Decision {
  results: NodeResult[];
  feasible: string[];
  /** true when only one node passed Filter, so the scheduler skipped scoring */
  scoringSkipped: boolean;
  best: number | null;
  winners: string[];
}

export function schedule(pod: PodSpec, nodes: NodeSpec[], assigned: Assigned[], strategy: Strategy): Decision {
  const results: NodeResult[] = nodes.map((node) => {
    const use = usage(node.name, assigned);
    return { node, use, rejected: filterNode(pod, node, use), scores: {}, total: null };
  });
  const feas = results.filter((r) => !r.rejected);
  const scoringSkipped = feas.length === 1;
  if (feas.length > 1) {
    const prefer = (pod.tolerations ?? []).filter((t) => !t.effect || t.effect === "PreferNoSchedule");
    const taintRaw = feas.map((r) => r.node.taints.filter((t) => t.effect === "PreferNoSchedule" && !prefer.some((x) => tolerates(x, t))).length);
    const taint = normalize(taintRaw, true);
    const hasPref = (pod.affinity?.nodeAffinity.preferredDuringSchedulingIgnoredDuringExecution ?? []).length > 0;
    const aff = hasPref ? normalize(feas.map((r) => preferredRaw(pod, r.node)), false) : null;
    feas.forEach((r, i) => {
      r.scores.TaintToleration = 3 * taint[i];
      if (aff) r.scores.NodeAffinity = 2 * aff[i];
      r.scores.NodeResourcesFit = fitScore(strategy, pod, r.node, r.use);
      if (!isBestEffort(pod)) r.scores.NodeResourcesBalancedAllocation = balancedScore(pod, r.node, r.use);
      r.scores.ImageLocality = imageScore(pod, r.node, nodes);
      r.total = Object.values(r.scores).reduce((a, b) => a + (b ?? 0), 0);
    });
  }
  const best = feas.length > 1 ? Math.max(...feas.map((r) => r.total as number)) : null;
  const winners = feas.length === 1 ? [feas[0].node.name] : feas.filter((r) => r.total === best).map((r) => r.node.name);
  return { results, feasible: feas.map((r) => r.node.name), scoringSkipped, best, winners };
}

export interface Scenario {
  nodes: NodeSpec[];
  existing: { node: string; cpuMilli: number; memGi: number }[];
  sequence: PodSpec[];
  placed: Record<Strategy, (string | null)[]>;
}

/** Cluster state before pod k of the sequence: the existing pods plus the real scheduler's earlier placements. */
export function assignedBefore(sc: Scenario, strategy: Strategy, k: number): Assigned[] {
  const out: Assigned[] = sc.existing.map((e) => ({ node: e.node, cpuMilli: e.cpuMilli, memBytes: e.memGi * GI }));
  for (let i = 0; i < k; i++) {
    const node = sc.placed[strategy][i];
    if (node) out.push(asAssigned(sc.sequence[i], node));
  }
  return out;
}

export function step(sc: Scenario, strategy: Strategy, k: number): Decision {
  return schedule(sc.sequence[k], sc.nodes, assignedBefore(sc, strategy, k), strategy);
}
