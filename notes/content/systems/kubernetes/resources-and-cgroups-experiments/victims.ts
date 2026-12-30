// Who goes first when a node runs short of memory: the kubelet's order (rankMemoryPressure in
// pkg/kubelet/eviction/helpers.go, Kubernetes v1.38.0) and the kernel's (oom_badness in mm/oom_kill.c),
// for pods with one container of one process each. Run: node victims.ts
import { oomScoreAdj } from "./convert.ts";

const GiB = 2 ** 30;
const MiB = 2 ** 20;
export const node = 16 * GiB;
export const pods = [
  { name: "db", priority: 100000, request: 4 * GiB, used: 5 * GiB },
  { name: "web", priority: 0, request: 1 * GiB, used: 900 * MiB },
  { name: "cache", priority: 0, request: 512 * MiB, used: 700 * MiB },
];
type Pod = (typeof pods)[number];

export const kubelet = (a: Pod, b: Pod) =>
  Number(b.used > b.request) - Number(a.used > a.request) || a.priority - b.priority || b.used - b.request - (a.used - a.request);

/** In thousandths of the node's memory; the kernel does the same sum in pages. */
export const badness = (p: Pod) => (1000 * p.used) / node + oomScoreAdj(p.request, node);

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log("kubelet:", [...pods].sort(kubelet).map((p) => p.name).join(", "));
  console.log("kernel: ", [...pods].sort((a, b) => badness(b) - badness(a)).map((p) => `${p.name} (${Math.round(badness(p))})`).join(", "));
}
