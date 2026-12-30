// From a pod spec to what a node writes: the API server's defaults and checks,
// the kubelet's sums, and the conversions of convert.ts, as in Kubernetes
// v1.38.0 with its default settings on cgroup v2. Init containers, pod
// overhead, swap, huge pages and node-critical pods are left out.

import { containerWeight, cpuMax, oomScoreAdj, podWeight } from "../../../../../../content/systems/kubernetes/resources-and-cgroups-experiments/convert.ts";
import { type Node, parse, YamlError } from "./yaml.ts";

/** CPU in millicores, memory in bytes. */
export interface Amounts {
  cpu?: number;
  memory?: number;
}
export interface Resources {
  requests: Amounts;
  limits: Amounts;
}
export interface Pod {
  resources?: Resources;
  containers: { name: string; resources: Resources }[];
}
export type Kind = "requests" | "limits";
export type What = "cpu" | "memory";

/** One quantity in the text. `of` is a container's place, or -1 for the pod's own resources. */
export interface Leaf {
  of: number;
  owner: string;
  kind: Kind;
  what: What;
  text: string;
  start: number;
  end: number;
}

export type Qos = "Guaranteed" | "Burstable" | "BestEffort";

export interface Files {
  "cpu.weight": string;
  "cpu.max": string;
  "memory.max": string;
  "memory.min"?: string;
  oom_score_adj?: string;
}
export type FileName = keyof Files;

export interface Group {
  name: string;
  files: Files;
  /** What went into them, for the words beside each value. */
  from: Amounts & { cpuLimit?: number; memoryLimit?: number };
}

export interface Written {
  qos: Qos;
  /** What the scheduler counts against the node. */
  reserved: { cpu: number; memory: number };
  pod: Group;
  containers: Group[];
}

export const NODE = { cpu: 4000, memory: 16 * 2 ** 30 };

/** What stops a pod before any file is written. */
export class Refused extends Error {}

const SUFFIX: Record<string, number> = { "": 1, n: 1e-9, u: 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40, Pi: 2 ** 50 };

export function quantity(text: string, what: What): number {
  const m = /^\+?(\d+\.?\d*|\.\d+)(?:([numkMGTP]|[KMGTP]i)|[eE]([+-]?\d{1,2}))?$/.exec(text);
  if (!m) throw new Refused(`“${text}” is not a quantity`);
  const value = Number(m[1]) * (m[3] ? 10 ** Number(m[3]) : SUFFIX[m[2] ?? ""]) * (what === "cpu" ? 1000 : 1);
  // Rounded up to a whole millicore or byte, like Kubernetes; toFixed takes off floating-point dust.
  return Math.ceil(Number(value.toFixed(6)));
}

const child = (n: Node | undefined, key: string): Node | undefined => (n?.kind === "map" ? n.pairs.find((p) => p.key === key)?.value : undefined);

export function read(text: string): { pod: Pod; leaves: Leaf[] } {
  const top = parse(text);
  const spec = child(top, "spec") ?? top;
  const list = child(spec, "containers");
  if (list?.kind !== "list" || !list.items.length) throw new YamlError("a pod needs a list of containers");
  if (child(spec, "initContainers")) throw new YamlError("init containers are not worked out here");
  const leaves: Leaf[] = [];
  const resources = (of: number, owner: string, n: Node | undefined): Resources => {
    const r: Resources = { requests: {}, limits: {} };
    if (n && n.kind !== "map" && n.kind !== "null") throw new YamlError(`the resources of ${owner} hold no requests or limits`);
    for (const kind of ["requests", "limits"] as const) {
      const amounts = child(n, kind);
      if (amounts?.kind !== "map") continue;
      for (const p of amounts.pairs) {
        if ((p.key !== "cpu" && p.key !== "memory") || p.value.kind !== "scalar") continue;
        r[kind][p.key] = quantity(p.value.text, p.key);
        leaves.push({ of, owner, kind, what: p.key, text: p.value.text, start: p.start, end: p.end });
      }
    }
    return r;
  };
  const own = child(spec, "resources");
  const pod: Pod = { containers: [] };
  if (own) pod.resources = resources(-1, "the pod", own);
  list.items.forEach((c, i) => {
    const n = child(c, "name");
    const name = n?.kind === "scalar" ? n.text : `container ${i + 1}`;
    if (pod.containers.some((other) => other.name === name)) throw new Refused(`two containers are named ${name}`);
    pod.containers.push({ name, resources: resources(i, name, child(c, "resources")) });
  });
  return { pod, leaves };
}

export function without(pod: Pod, leaf: Leaf): Pod {
  const copy = structuredClone(pod);
  const r = leaf.of < 0 ? copy.resources! : copy.containers[leaf.of].resources;
  delete r[leaf.kind][leaf.what];
  return copy;
}

const WHAT = ["cpu", "memory"] as const;
const sum = (xs: (number | undefined)[]): number => xs.reduce((a: number, x) => a + (x ?? 0), 0);

/** What the API server fills in, and what it turns away. */
export function admit(written: Pod): Pod {
  const pod = structuredClone(written);
  const all = pod.containers.map((c) => c.resources);
  for (const r of all) for (const w of WHAT) r.requests[w] ??= r.limits[w];
  const own = pod.resources;
  const set = own && WHAT.some((w) => own.requests[w] !== undefined || own.limits[w] !== undefined);
  if (own && set) {
    for (const w of WHAT) {
      if (all.some((r) => r.requests[w] !== undefined)) own.requests[w] ??= sum(all.map((r) => r.requests[w]));
      own.requests[w] ??= own.limits[w];
    }
    for (const w of WHAT) {
      if (own.requests[w] !== undefined && all.every((r) => r.limits[w] !== undefined)) own.limits[w] ??= Math.max(own.requests[w], sum(all.map((r) => r.limits[w])));
    }
  }
  const word = { cpu: "CPU", memory: "memory" };
  for (const [name, r] of [...pod.containers.map((c) => [c.name, c.resources] as const), ...(own ? [["the pod", own] as const] : [])]) {
    for (const w of WHAT) if (r.limits[w] !== undefined && r.requests[w]! > r.limits[w]) throw new Refused(`the ${word[w]} request of ${name} is above its limit`);
  }
  if (own) {
    for (const w of WHAT) {
      if (own.requests[w] !== undefined && sum(all.map((r) => r.requests[w])) > own.requests[w]) throw new Refused(`the containers request more ${word[w]} than the pod does`);
      if (own.limits[w] !== undefined && all.some((r) => (r.limits[w] ?? 0) > own.limits[w]!)) throw new Refused(`a container’s ${word[w]} limit is above the pod’s`);
    }
  }
  return pod;
}

function qosOf(all: Resources[]): Qos {
  const classes = all.flatMap((r) =>
    WHAT.map((w): Qos => {
      const [q, l] = [r.requests[w] ?? 0, r.limits[w] ?? 0];
      return q !== l ? "Burstable" : q === 0 ? "BestEffort" : "Guaranteed";
    }),
  );
  return classes.every((c) => c === classes[0]) ? classes[0] : "Burstable";
}

export function write(written: Pod): Written {
  const pod = admit(written);
  const all = pod.containers.map((c) => c.resources);
  const own = pod.resources;
  const hasOwn = own && WHAT.some((w) => own.requests[w] !== undefined || own.limits[w] !== undefined);
  const qos = qosOf(hasOwn ? [own] : all);
  const request = (w: What): number => own?.requests[w] ?? sum(all.map((r) => r.requests[w]));
  // The pod gets a cap only if every container has one, or if it has its own.
  const limit = (w: What): number => own?.limits[w] ?? (all.every((r) => r.limits[w]) ? sum(all.map((r) => r.limits[w])) : 0);
  const bytes = (n: number): string => (n ? String(n) : "max");
  const reserved = { cpu: request("cpu"), memory: request("memory") };
  const spare = own ? Math.trunc((reserved.memory - sum(all.map((r) => r.requests.memory))) / all.length) : 0;
  return {
    qos,
    reserved,
    pod: {
      name: "pod",
      files: { "cpu.weight": String(podWeight(reserved.cpu)), "cpu.max": cpuMax(limit("cpu")), "memory.max": bytes(limit("memory")) },
      from: { ...reserved, cpuLimit: limit("cpu"), memoryLimit: limit("memory") },
    },
    containers: pod.containers.map(({ name, resources: r }) => {
      // A container without a limit is shown the pod's, which caps it anyway.
      const cpuLimit = r.limits.cpu || own?.limits.cpu || 0;
      const memoryLimit = r.limits.memory || own?.limits.memory || 0;
      const cpu = r.requests.cpu ?? cpuLimit;
      const memory = (r.requests.memory ?? 0) + spare;
      return {
        name,
        files: {
          "cpu.weight": String(containerWeight(cpu)),
          "cpu.max": cpuMax(cpuLimit),
          "memory.max": bytes(memoryLimit),
          "memory.min": "0",
          oom_score_adj: String(qos === "Guaranteed" ? -997 : qos === "BestEffort" ? 1000 : oomScoreAdj(memory, NODE.memory)),
        },
        from: { cpu, memory, cpuLimit, memoryLimit },
      };
    }),
  };
}

export interface Effect {
  /** What would be written without the quantity; null if the API server would then refuse the pod. */
  after: Written | null;
  why?: string;
  /** Files that change, as "pod/cpu.max" or "web/cpu.weight"; the processes' OOM scores apart. */
  cgroup: string[];
  scores: string[];
}

export function effect(pod: Pod, leaf: Leaf): Effect {
  const now = write(pod);
  let after: Written;
  try {
    after = write(without(pod, leaf));
  } catch (e) {
    if (e instanceof Refused) return { after: null, why: e.message, cgroup: [], scores: [] };
    throw e;
  }
  const cgroup: string[] = [];
  const scores: string[] = [];
  [now.pod, ...now.containers].forEach((g, i) => {
    const h = [after.pod, ...after.containers][i];
    for (const f of Object.keys(g.files) as FileName[]) {
      if (g.files[f] !== h.files[f]) (f === "oom_score_adj" ? scores : cgroup).push(`${g.name}/${f}`);
    }
  });
  return { after, cgroup, scores };
}

const two = (pod: string, web: string, logger: string): string => `spec:\n${pod}  containers:\n  - name: web\n    resources:\n${web}  - name: logger\n    resources:\n${logger}`;
const WEB = `      requests: {cpu: 250m, memory: 256Mi}\n      limits: {cpu: "1", memory: 512Mi}\n`;

/** Pods that phrases in the text put into the editor. */
export const PODS = {
  opening: two("", WEB, `      requests: {cpu: 50m, memory: 64Mi}\n      limits: {cpu: 200m, memory: 128Mi}`),
  shared: two(`  resources:\n    limits: {cpu: "1", memory: 512Mi}\n`, `      requests: {cpu: 250m, memory: 256Mi}\n`, `      requests: {cpu: 50m, memory: 64Mi}`),
  guaranteed: two("", `      requests: {cpu: "1", memory: 512Mi}\n      limits: {cpu: "1", memory: 512Mi}\n`, `      requests: {cpu: 200m, memory: 128Mi}\n      limits: {cpu: 200m, memory: 128Mi}`),
};
export const START = { pod: PODS.opening, select: "web.limits.cpu" };
export const leafId = (l: Leaf): string => `${l.of < 0 ? "pod" : l.owner}.${l.kind}.${l.what}`;
