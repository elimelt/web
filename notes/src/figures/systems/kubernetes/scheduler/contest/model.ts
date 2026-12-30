// Filter and Score of kube-scheduler v1.38.0 for pods without volumes, claims,
// spread constraints or pod affinity, on the eight recorded nodes. The two
// resource scores are the printed file, score.js; the rest follows the Go
// source. model.test.ts compares every total with the real scheduler's log.

import { balance, fullness, room } from "../../../../../../content/systems/kubernetes/scheduler-experiments/score.js";
import data from "./data.json" with { type: "json" };

interface Taint { key: string; value?: string; effect: string }
interface Toleration { key: string; operator: string; value?: string; effect: string }
interface Term { weight: number; preference: { matchExpressions: { key: string; values: string[] }[] } }

export interface Node { name: string; cpu: number; mem: number; labels: Record<string, string>; taints: Taint[]; cordoned: boolean; images: [string, number][] }
export interface Pod { name: string; cpu: number; mem: number; bare: boolean; image: string; tolerations: Toleration[]; selector: Record<string, string>; prefers: Term[] }
export type Strategy = "LeastAllocated" | "MostAllocated";
/** Where each pod is, by its number: a node, null while it waits, undefined before its turn. */
export type Places = (string | null | undefined)[];
export type Reason = "cordoned" | "taint" | "label" | "cpu" | "memory";

const MIB = 1024 * 1024;
type RawPod = { name: string; cpuMilli: number | null; memMi: number | null; image?: string; tolerations?: Toleration[]; nodeSelector?: Record<string, string>; affinity?: { nodeAffinity: { preferredDuringSchedulingIgnoredDuringExecution: Term[] } } };

export const NODES: Node[] = data.nodes.map((n) => ({
  name: n.name,
  cpu: n.cpu * 1000,
  mem: n.memGi * 1024,
  labels: { "topology.kubernetes.io/zone": `zone-${n.zone}`, ...(n.labels as Record<string, string>) },
  taints: n.taints,
  cordoned: n.unschedulable,
  images: n.images as [string, number][],
}));
export const PODS: Pod[] = (data.sequence as unknown as RawPod[]).map((p) => ({
  name: p.name,
  cpu: p.cpuMilli ?? 0,
  mem: p.memMi ?? 0,
  bare: p.cpuMilli === null,
  image: p.image ?? "",
  tolerations: p.tolerations ?? [],
  selector: p.nodeSelector ?? {},
  prefers: p.affinity?.nodeAffinity.preferredDuringSchedulingIgnoredDuringExecution ?? [],
}));
export const EXISTING = data.existing.map((e) => ({ node: e.node, cpu: e.cpuMilli, mem: e.memGi * 1024 }));
export const RECORDED = data.placed as Record<Strategy, (string | null)[]>;
export const TOTALS = data.totals as Record<Strategy, Record<string, Record<string, number>>>;
export const ARRIVAL = PODS.map((_, i) => i);
export const HUGE = PODS.findIndex((p) => p.name === "huge-1");
/** The nodes that take pods with no special wishes. */
export const ORDINARY = NODES.filter((n) => !n.cordoned && !n.taints.some((t) => t.effect === "NoSchedule"));

export const node = (name: string): Node => NODES.find((n) => n.name === name)!;

export interface Use { cpu: number; mem: number; /** as the room score counts it */ countedCpu: number; countedMem: number }

// A container with no requests is counted as 100m and 200 MiB when nodes are
// marked, and as nothing when they are filtered.
const counted = (p: Pod) => (p.bare ? { cpu: 100, mem: 200 } : p);

export function use(name: string, places: Places): Use {
  const u: Use = { cpu: 0, mem: 0, countedCpu: 0, countedMem: 0 };
  for (const e of EXISTING) {
    if (e.node !== name) continue;
    u.cpu += e.cpu;
    u.mem += e.mem;
  }
  u.countedCpu = u.cpu;
  u.countedMem = u.mem;
  places.forEach((at, i) => {
    if (at !== name) return;
    const c = counted(PODS[i]);
    u.cpu += PODS[i].cpu;
    u.mem += PODS[i].mem;
    u.countedCpu += c.cpu;
    u.countedMem += c.mem;
  });
  return u;
}

export function free(name: string, places: Places): { cpu: number; mem: number } {
  const n = node(name);
  const u = use(name, places);
  return { cpu: n.cpu - u.cpu, mem: n.mem - u.mem };
}

const tolerates = (p: Pod, t: Taint): boolean => p.tolerations.some((x) => x.key === t.key && x.effect === t.effect && (x.operator === "Exists" || x.value === t.value));

/** Why the node can't take the pod, in the scheduler's order; empty when it can. */
export function refusals(p: Pod, n: Node, places: Places): Reason[] {
  if (n.cordoned) return ["cordoned"];
  if (n.taints.some((t) => t.effect === "NoSchedule" && !tolerates(p, t))) return ["taint"];
  if (Object.entries(p.selector).some(([k, v]) => n.labels[k] !== v)) return ["label"];
  const left = free(n.name, places);
  const out: Reason[] = [];
  if (p.cpu > 0 && p.cpu > left.cpu) out.push("cpu");
  if (p.mem > 0 && p.mem > left.mem) out.push("memory");
  return out;
}

export const fits = (p: Pod, places: Places): Node[] => NODES.filter((n) => !refusals(p, n, places).length);

/** What `kubectl describe pod` begins with, put together as FitError.Error() does. */
export function message(p: Pod, places: Places): string {
  const words: Record<Reason, string> = {
    cordoned: "node(s) were unschedulable",
    taint: "node(s) had untolerated taint(s)",
    label: "node(s) didn't match Pod's node affinity/selector",
    cpu: "Insufficient cpu",
    memory: "Insufficient memory",
  };
  const counts = new Map<string, number>();
  for (const n of NODES) for (const r of refusals(p, n, places)) counts.set(words[r], (counts.get(words[r]) ?? 0) + 1);
  return `0/${NODES.length} nodes are available: ${[...counts].map(([w, k]) => `${k} ${w}`).sort().join(", ")}.`;
}

export interface Marks { taint: number; affinity?: number; room: number; balance?: number; image: number; total: number }

/** Scales so the largest raw value becomes 100; reversed, the largest becomes 0. */
export function normalize(raw: number[], reverse: boolean): number[] {
  const max = Math.max(0, ...raw);
  if (!max) return raw.map(() => (reverse ? 100 : 0));
  return raw.map((r) => (reverse ? 100 - Math.floor((100 * r) / max) : Math.floor((100 * r) / max)));
}

function image(p: Pod, n: Node): number {
  const here = n.images.find(([name]) => name === p.image);
  const spread = NODES.filter((m) => m.images.some(([name]) => name === p.image)).length / NODES.length;
  const size = here ? Math.trunc(here[1] * spread) : 0;
  const [low, high] = [23 * MIB, 1000 * MIB];
  return Math.floor((100 * (Math.min(Math.max(size, low), high) - low)) / (high - low));
}

export interface Decision { feasible: string[]; marks: Record<string, Marks>; winners: string[] }

export function decide(p: Pod, places: Places, strategy: Strategy): Decision {
  const ok = fits(p, places);
  const names = ok.map((n) => n.name);
  // One node left: the scheduler takes it without marking.
  if (ok.length < 2) return { feasible: names, marks: {}, winners: names };
  const taints = normalize(ok.map((n) => n.taints.filter((t) => t.effect === "PreferNoSchedule" && !tolerates(p, t)).length), true);
  const wishes = normalize(ok.map((n) => p.prefers.filter((t) => t.preference.matchExpressions.every((e) => e.values.includes(n.labels[e.key]))).reduce((a, t) => a + t.weight, 0)), false);
  const marks: Record<string, Marks> = {};
  ok.forEach((n, i) => {
    const u = use(n.name, places);
    const c = counted(p);
    const m: Marks = {
      taint: 3 * taints[i],
      ...(p.prefers.length ? { affinity: 2 * wishes[i] } : {}),
      room: (strategy === "LeastAllocated" ? room : fullness)({ cpu: n.cpu, mem: n.mem, usedCpu: u.countedCpu, usedMem: u.countedMem }, c),
      ...(p.bare ? {} : { balance: balance({ cpu: n.cpu, mem: n.mem, usedCpu: u.cpu, usedMem: u.mem }, p) }),
      image: image(p, n),
      total: 0,
    };
    m.total = m.taint + (m.affinity ?? 0) + m.room + (m.balance ?? 0) + m.image;
    marks[n.name] = m;
  });
  const best = Math.max(...names.map((n) => marks[n].total));
  return { feasible: names, marks, winners: names.filter((n) => marks[n].total === best) };
}

/** Places the pods one by one in this order. Ties go to `tie`, by default what the recorded run chose. */
export function run(order: number[], strategy: Strategy, tie?: (winners: string[], pod: number) => string): Places {
  const places: Places = PODS.map(() => undefined);
  const recorded = (w: string[], i: number) => (w.includes(RECORDED[strategy][i]!) ? RECORDED[strategy][i]! : w[0]);
  for (const i of order) {
    const { winners } = decide(PODS[i], places, strategy);
    places[i] = winners.length ? (winners.length > 1 ? (tie ?? recorded)(winners, i) : winners[0]) : null;
  }
  return places;
}

/** The arrival order with huge-1 moved to this place, counted from 1. */
export function hugeAt(place: number): number[] {
  const rest = ARRIVAL.filter((i) => i !== HUGE);
  rest.splice(place - 1, 0, HUGE);
  return rest;
}

/** The pods as they stood just before the pod at this step of the order. */
export const before = (places: Places, order: number[], step: number): Places => {
  const out: Places = PODS.map(() => undefined);
  for (const i of order.slice(0, step)) out[i] = places[i];
  return out;
};

/**
 * Preemption on one node: take every pod of the sequence off, then put back
 * as many as still leave room, the longest-running first. All of them share
 * one priority, lower than the newcomer's. Returns who has to go.
 */
export function victims(p: Pod, name: string, places: Places): number[] | null {
  const mine = ARRIVAL.filter((i) => places[i] === name);
  const trial = [...places];
  for (const i of mine) trial[i] = undefined;
  if (refusals(p, node(name), trial).length) return null;
  const out: number[] = [];
  for (const i of mine) {
    trial[i] = name;
    if (refusals(p, node(name), trial).length) {
      trial[i] = undefined;
      out.push(i);
    }
  }
  return out;
}

export const freeCpu = (places: Places): number => ORDINARY.reduce((a, n) => a + free(n.name, places).cpu, 0);
export const nodesUsed = (places: Places): number => new Set(places.filter(Boolean)).size;
