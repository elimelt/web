// Replays a recorded sequence of API writes (one Deployment, its ReplicaSets and Pods) into the state of every
// object after each write, and checks the ordering invariants the control loops guarantee. No DOM access.

export const WRITERS = ["kubectl", "deployment-controller", "replicaset-controller", "scheduler", "kubelet"] as const;
export type Writer = (typeof WRITERS)[number];
export type Kind = "Deployment" | "ReplicaSet" | "Pod";
export type Phase = "create" | "rollout";

export interface Step {
  rv: number;
  t_ms: number;
  phase: Phase;
  writer: string;
  kind: Kind;
  name: string;
  op: string;
  change: string;
  state: Record<string, string | number | boolean | null>;
  gone: boolean;
}

export interface DeploymentState {
  gen: number;
  og: number;
  rev: string | null;
  replicas: number;
  updated: number;
  ready: number;
  available: number;
  unavailable: number;
  terminating: number;
}

export interface RsState {
  name: string;
  hash: string;
  rev: string | null;
  spec: number;
  replicas: number;
  ready: number;
  available: number;
  og: number;
  terminating: number;
}

export type PodStage = "pending" | "bound" | "creating" | "sandbox" | "ready" | "deleting" | "stopped";

export interface PodState {
  name: string;
  hash: string;
  stage: PodStage;
  node: boolean;
  ready: boolean;
  deleting: boolean;
  phase: string | null;
}

export interface Snapshot {
  index: number;
  step: Step;
  deployment: DeploymentState | null;
  rs: RsState[];
  pods: PodState[];
}

export const STAGE_TEXT: Record<PodStage, string> = {
  pending: "created, unscheduled",
  bound: "bound to the node",
  creating: "kubelet: ContainerCreating",
  sandbox: "sandbox up, IP assigned",
  ready: "running, Ready",
  deleting: "terminating",
  stopped: "stopped (phase Failed)",
};

export function podStage(s: Step["state"]): PodStage {
  if (s.phase === "Failed" || s.phase === "Succeeded") return "stopped";
  if (s.deleting) return "deleting";
  if (s.ready) return "ready";
  if (s.sandbox || s.ip) return "sandbox";
  if (s.container) return "creating";
  if (s.node) return "bound";
  return "pending";
}

const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : null);

/** The state of every object after each write, in write order. */
export function replay(steps: Step[]): Snapshot[] {
  let dep: DeploymentState | null = null;
  const rs = new Map<string, RsState>();
  const pods = new Map<string, PodState>();
  return steps.map((step, index) => {
    const s = step.state;
    if (step.kind === "Deployment") {
      dep = {
        gen: num(s.gen),
        og: num(s.og),
        rev: str(s.rev),
        replicas: num(s.replicas),
        updated: num(s.updated),
        ready: num(s.ready),
        available: num(s.available),
        unavailable: num(s.unavailable),
        terminating: num(s.terminating),
      };
    } else if (step.kind === "ReplicaSet") {
      rs.set(step.name, {
        name: step.name,
        hash: String(s.hash),
        rev: str(s.rev),
        spec: num(s.spec),
        replicas: num(s.replicas),
        ready: num(s.ready),
        available: num(s.available),
        og: num(s.og),
        terminating: num(s.terminating),
      });
    } else if (step.gone) {
      pods.delete(step.name);
    } else {
      pods.set(step.name, {
        name: step.name,
        hash: String(s.hash),
        stage: podStage(s),
        node: Boolean(s.node),
        ready: Boolean(s.ready),
        deleting: Boolean(s.deleting),
        phase: str(s.phase),
      });
    }
    return { index, step, deployment: dep ? { ...dep } : null, rs: [...rs.values()].map((r) => ({ ...r })), pods: [...pods.values()].map((p) => ({ ...p })) };
  });
}

/** Index range [from, to) of a phase's writes. */
export function phaseRange(steps: Step[], phase: Phase): [number, number] {
  const from = steps.findIndex((s) => s.phase === phase);
  let to = from;
  while (to < steps.length && steps[to].phase === phase) to += 1;
  return [from, to];
}

export function lane(writer: string): number {
  const i = (WRITERS as readonly string[]).indexOf(writer);
  return i < 0 ? WRITERS.length : i;
}

/**
 * Ordering and counting invariants of the recorded sequence. Returns a list of violations (empty when the
 * recording is consistent with how the controllers work).
 */
export function check(steps: Step[], replicas = 3, maxSurge = 1, maxUnavailable = 0): string[] {
  const bad: string[] = [];
  const seen = new Set<string>();
  const rsCreatedAt = new Map<string, number>();
  const boundAt = new Map<string, number>();
  steps.forEach((s, i) => {
    if (i > 0 && s.rv <= steps[i - 1].rv) bad.push(`write ${i}: resourceVersion not increasing`);
    const key = `${s.kind}/${s.name}`;
    if (s.op === "create") {
      if (seen.has(key)) bad.push(`write ${i}: ${key} created twice`);
      seen.add(key);
      if (s.kind === "ReplicaSet") rsCreatedAt.set(String(s.state.hash), i);
      if (s.kind === "Pod") {
        const r = rsCreatedAt.get(String(s.state.hash));
        if (r === undefined || r > i) bad.push(`write ${i}: pod ${s.name} created before its ReplicaSet`);
        if (s.writer !== "replicaset-controller") bad.push(`write ${i}: pod created by ${s.writer}`);
      }
    } else if (!seen.has(key)) bad.push(`write ${i}: ${key} written before it was created`);
    if (s.kind === "Pod" && s.op === "binding") {
      if (s.writer !== "scheduler") bad.push(`write ${i}: binding by ${s.writer}`);
      if (boundAt.has(s.name)) bad.push(`write ${i}: ${s.name} bound twice`);
      boundAt.set(s.name, i);
    }
    if (s.kind === "Pod" && s.writer === "kubelet" && !boundAt.has(s.name)) bad.push(`write ${i}: kubelet wrote ${s.name} before it was bound`);
  });
  const snaps = replay(steps);
  const [rf] = phaseRange(steps, "rollout");
  snaps.forEach((sn, i) => {
    const specSum = sn.rs.reduce((a, r) => a + r.spec, 0);
    if (specSum > replicas + maxSurge) bad.push(`write ${i}: ReplicaSets want ${specSum} pods, more than ${replicas}+${maxSurge}`);
    if (rf >= 0 && i >= rf) {
      const avail = sn.pods.filter((p) => p.ready && !p.deleting).length;
      if (avail < replicas - maxUnavailable) bad.push(`write ${i}: only ${avail} ready pods during the rolling update`);
    }
  });
  for (const phase of ["create", "rollout"] as const) {
    const [, to] = phaseRange(steps, phase);
    if (to <= 0) continue;
    const end = snaps[to - 1];
    const newest = end.rs.reduce((a, r) => (Number(r.rev) > Number(a.rev) ? r : a), end.rs[0]);
    const live = end.pods.filter((p) => !p.deleting && p.stage !== "stopped");
    if (live.length !== replicas || live.some((p) => p.hash !== newest.hash || !p.ready)) bad.push(`end of ${phase}: pods do not match the newest ReplicaSet`);
    if (newest.spec !== replicas || newest.ready !== replicas) bad.push(`end of ${phase}: newest ReplicaSet not at ${replicas}/${replicas}`);
    for (const r of end.rs) if (r !== newest && r.spec !== 0) bad.push(`end of ${phase}: old ReplicaSet ${r.hash} still wants ${r.spec}`);
    const d = end.deployment;
    if (!d || d.og !== d.gen || d.updated !== replicas || d.available !== replicas) bad.push(`end of ${phase}: Deployment status not converged`);
    const created = steps.slice(phaseRange(steps, phase)[0], to).filter((s) => s.kind === "Pod" && s.op === "create").length;
    if (created !== replicas) bad.push(`${phase}: ${created} pods created, expected ${replicas}`);
  }
  return bad;
}

/** A value held over [t0, t1), times in ms from the start of the phase. */
export interface Seg<T> {
  v: T;
  t0: number;
  t1: number;
}

export interface Timeline {
  /** time of the phase's last write, ms */
  end: number;
  rs: { name: string; rev: string | null; segs: Seg<number>[] }[];
  pods: { name: string; hash: string; segs: Seg<PodStage>[] }[];
  /** pods Ready and not terminating */
  ready: Seg<number>[];
}

/**
 * Each object's state over one phase, from the replayed writes: every ReplicaSet's spec.replicas, every
 * Pod's stage, and the number of Ready pods that are not terminating. Objects that existed before the phase
 * start at time 0 with the state the previous phase left them in.
 */
export function timeline(steps: Step[], phase: Phase): Timeline {
  const snaps = replay(steps);
  const [from, to] = phaseRange(steps, phase);
  const end = steps[to - 1].t_ms;
  const rs = new Map<string, Timeline["rs"][number]>();
  const pods = new Map<string, Timeline["pods"][number]>();
  const ready: Seg<number>[] = [];
  const put = <T>(segs: Seg<T>[], v: T, t: number): void => {
    const last = segs[segs.length - 1];
    if (last && last.t1 === Infinity) {
      if (last.v === v) return;
      last.t1 = Math.max(last.t0, t);
    }
    segs.push({ v, t0: last ? Math.max(last.t1, t) : t, t1: Infinity });
  };
  const close = <T>(segs: Seg<T>[], t: number): void => {
    const last = segs[segs.length - 1];
    if (last && last.t1 === Infinity) last.t1 = Math.max(last.t0, t);
  };
  for (let k = Math.max(0, from - 1); k < to; k++) {
    const sn = snaps[k];
    const t = k < from ? 0 : steps[k].t_ms;
    for (const r of sn.rs) {
      if (!rs.has(r.name)) rs.set(r.name, { name: r.name, rev: r.rev, segs: [] });
      const e = rs.get(r.name)!;
      e.rev = r.rev;
      put(e.segs, r.spec, t);
    }
    const live = new Set(sn.pods.map((p) => p.name));
    for (const p of sn.pods) {
      if (!pods.has(p.name)) pods.set(p.name, { name: p.name, hash: p.hash, segs: [] });
      put(pods.get(p.name)!.segs, p.stage, t);
    }
    for (const [name, e] of pods) if (!live.has(name)) close(e.segs, t);
    put(ready, sn.pods.filter((p) => p.ready && !p.deleting).length, t);
  }
  for (const e of rs.values()) close(e.segs, end);
  for (const e of pods.values()) close(e.segs, end);
  close(ready, end);
  return { end, rs: [...rs.values()].sort((a, b) => Number(a.rev) - Number(b.rev)), pods: [...pods.values()], ready };
}
