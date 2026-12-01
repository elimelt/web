// Progressive filling over two resources (CPU, memory) with indivisible tasks.
// Each user runs identical tasks with a fixed demand vector. At every step the
// user with the lowest fairness metric whose next task still fits receives
// one task; ties go to the earlier user. Filling stops when no user's next
// task fits. The metric decides the policy:
//   drf    dominant share, max over resources of used / capacity
//   asset  sum over resources of used / capacity (asset fairness)
//   cpu    CPU share alone (single-resource fairness)
// No DOM here: the tests and render.ts run this in Node.

export type Policy = "drf" | "asset" | "cpu";
export const POLICIES: { id: Policy; label: string }[] = [
  { id: "drf", label: "DRF" },
  { id: "asset", label: "Asset fairness" },
  { id: "cpu", label: "CPU share only" },
];

export const RES = ["CPU", "memory"] as const;
export const UNIT = ["CPU", "GB"] as const;

export interface User {
  name: string;
  demand: [number, number];
}

export interface Instance {
  cap: [number, number];
  users: User[];
}

export interface Step {
  /** The user granted a task at this step. */
  user: number;
  /** Each user's metric just before the grant, and whether its next task fit. */
  before: number[];
  fits: boolean[];
}

export interface Run {
  steps: Step[];
  /** Tasks per user after k steps is tasksAt(run, k). */
  final: number[];
  stop: "full" | "limit" | "empty";
}

export const MAX_STEPS = 300;
const EPS = 1e-12;

export function used(inst: Instance, tasks: number[]): [number, number] {
  const u: [number, number] = [0, 0];
  inst.users.forEach((x, i) => {
    u[0] += tasks[i] * x.demand[0];
    u[1] += tasks[i] * x.demand[1];
  });
  return u;
}

/** Fraction of each resource a user holds. */
export function shares(inst: Instance, tasks: number[], i: number): [number, number] {
  const d = inst.users[i].demand;
  return [inst.cap[0] ? (tasks[i] * d[0]) / inst.cap[0] : 0, inst.cap[1] ? (tasks[i] * d[1]) / inst.cap[1] : 0];
}

export function dominant(inst: Instance, tasks: number[], i: number): number {
  return Math.max(...shares(inst, tasks, i));
}

/** Index of the resource a user's demand is dominated by (0 CPU, 1 memory). */
export function dominantResource(inst: Instance, i: number): 0 | 1 {
  const d = inst.users[i].demand;
  const s0 = inst.cap[0] ? d[0] / inst.cap[0] : 0;
  const s1 = inst.cap[1] ? d[1] / inst.cap[1] : 0;
  return s1 > s0 + EPS ? 1 : 0;
}

export function metric(policy: Policy, inst: Instance, tasks: number[], i: number): number {
  const [a, b] = shares(inst, tasks, i);
  if (policy === "drf") return Math.max(a, b);
  if (policy === "asset") return a + b;
  return a;
}

function fits(inst: Instance, use: [number, number], i: number): boolean {
  const d = inst.users[i].demand;
  if (d[0] <= 0 && d[1] <= 0) return false;
  return use[0] + d[0] <= inst.cap[0] + EPS && use[1] + d[1] <= inst.cap[1] + EPS;
}

export function fill(inst: Instance, policy: Policy): Run {
  const n = inst.users.length;
  const tasks = new Array(n).fill(0);
  const steps: Step[] = [];
  const use: [number, number] = [0, 0];
  while (steps.length < MAX_STEPS) {
    const before = inst.users.map((_, i) => metric(policy, inst, tasks, i));
    const ok = inst.users.map((_, i) => fits(inst, use, i));
    let pick = -1;
    for (let i = 0; i < n; i++) {
      if (!ok[i]) continue;
      if (pick < 0 || before[i] < before[pick] - EPS) pick = i;
    }
    if (pick < 0) return { steps, final: tasks, stop: steps.length ? "full" : "empty" };
    steps.push({ user: pick, before, fits: ok });
    tasks[pick] += 1;
    use[0] += inst.users[pick].demand[0];
    use[1] += inst.users[pick].demand[1];
  }
  return { steps, final: tasks, stop: "limit" };
}

export function tasksAt(run: Run, n: number, k: number): number[] {
  const t = new Array(n).fill(0);
  for (let s = 0; s < k; s++) t[run.steps[s].user] += 1;
  return t;
}

/** Tasks a user could run on a static 1/n slice of every resource. */
export function partitionTasks(inst: Instance, i: number): number {
  const n = inst.users.length;
  const d = inst.users[i].demand;
  let best = Infinity;
  for (let r = 0; r < 2; r++) if (d[r] > 0) best = Math.min(best, Math.floor(inst.cap[r] / n / d[r] + EPS));
  return Number.isFinite(best) ? best : 0;
}

export interface Preset {
  id: string;
  policy: Policy;
  inst: Instance;
}

export const PRESETS: Preset[] = [
  // The DRF paper's running example (Ghodsi et al., NSDI 2011).
  { id: "paper", policy: "drf", inst: { cap: [9, 18], users: [{ name: "A", demand: [1, 4] }, { name: "B", demand: [3, 1] }] } },
  // A balanced user beside a CPU-heavy one, under asset fairness: A ends
  // with fewer tasks than a static half of the cluster would give it.
  { id: "asset", policy: "asset", inst: { cap: [24, 24], users: [{ name: "A", demand: [2, 2] }, { name: "B", demand: [4, 1] }] } },
];

export function preset(id?: string): Preset {
  const p = PRESETS.find((x) => x.id === id) ?? PRESETS[0];
  return { id: p.id, policy: p.policy, inst: { cap: [...p.inst.cap], users: p.inst.users.map((u) => ({ name: u.name, demand: [...u.demand] })) } };
}
