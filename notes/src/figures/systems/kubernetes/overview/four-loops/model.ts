// Four components of Kubernetes as rules over stored records. A rule reads the
// records and names the writes it would make; nothing passes between rules but
// the records. The Deployment rule follows rolling.go and sync.go of v1.38.0.

export type Who = "deployment" | "replicaset" | "scheduler" | "kubelet";
export const WHO: Who[] = ["deployment", "replicaset", "scheduler", "kubelet"];
export type Image = "v1" | "v2";

export interface ReplicaSet {
  image: Image;
  /** spec.replicas, written by the Deployment controller. */
  want: number;
  /** status.readyReplicas, written by the ReplicaSet controller. */
  ready: number;
  /** The Deployment's replicas and most pods allowed when this was last sized (two annotations in the real one). */
  desired: number;
  max: number;
  born: number;
}

export interface Pod {
  id: number;
  image: Image;
  node: string;
  ready: boolean;
  /** Has a deletionTimestamp; the kubelet still has to stop it and remove the record. */
  stopping: boolean;
}

export interface Records {
  image: Image;
  replicas: number;
  /** Raised by the API server when the Deployment's spec changes. */
  generation: number;
  /** status.observedGeneration and status.readyReplicas. */
  seen: number;
  ready: number;
  sets: ReplicaSet[];
  pods: Pod[];
  /** Pods ever created. */
  created: number;
}

export interface Write {
  who: Who;
  /** Groups writes that read alike: "create 3 pods". */
  kind: "make" | "size" | "report" | "create" | "delete" | "count" | "bind" | "start" | "remove";
  did: string;
  /** The fields it fills, as they are named on the page. */
  at: string;
  apply: (s: Records) => void;
}

export interface Limits {
  surge: number;
  unavailable: number;
}

/** 25% each, the extra rounded up and the missing rounded down, as ResolveFenceposts does. */
export function limits(replicas: number, surgeShare = 0.25, unavailableShare = 0.25): Limits {
  const surge = Math.ceil(replicas * surgeShare);
  const unavailable = Math.floor(replicas * unavailableShare);
  return { surge, unavailable: surge || unavailable ? unavailable : 1 };
}

export const apply = (replicas = 3, image: Image = "v1"): Records => ({ image, replicas, generation: 1, seen: 0, ready: 0, sets: [], pods: [], created: 0 });
export const podName = (id: number): string => (id > 26 ? podName(Math.floor((id - 1) / 26)) : "") + String.fromCharCode(97 + ((id - 1) % 26));
export const active = (s: Records, image: Image): Pod[] => s.pods.filter((p) => p.image === image && !p.stopping);

/* ---- What a user does: change the Deployment's spec, or delete a pod */

export function setSpec(s: Records, change: { image?: Image; replicas?: number }): void {
  if ((change.image ?? s.image) === s.image && (change.replicas ?? s.replicas) === s.replicas) return;
  Object.assign(s, change);
  s.generation++;
}

/** A pod with no node goes at once. One with a node is marked, and its kubelet removes it. */
export function deletePod(s: Records, id: number): void {
  const p = s.pods.find((q) => q.id === id);
  if (p?.node) p.stopping = true;
  else s.pods = s.pods.filter((q) => q.id !== id);
}

/* ---- The four rules */

const sum = (rs: ReplicaSet[], f: (r: ReplicaSet) => number): number => rs.reduce((a, r) => a + f(r), 0);

/** The sizes the Deployment controller would write now, from the ReplicaSets alone. */
export function sizes(s: Records, max = limits(s.replicas)): Map<ReplicaSet, number> {
  const out = new Map<ReplicaSet, number>();
  const cur = s.sets.find((r) => r.image === s.image);
  const act = s.sets.filter((r) => r.want > 0);
  const top = s.replicas + max.surge;
  const total = sum(act, (r) => r.want);

  // The Deployment was scaled since a ReplicaSet was last sized: sync.go, scale().
  if (act.some((r) => r.desired !== s.replicas)) {
    if (act.length === 1) return act[0].want === s.replicas ? out : out.set(act[0], s.replicas);
    if (cur && cur.want === s.replicas && cur.ready === s.replicas) {
      for (const r of act) if (r !== cur) out.set(r, 0);
      return out;
    }
    const add = top - total;
    const order = [...act].sort((a, b) => b.want - a.want || (add > 0 ? b.born - a.born : a.born - b.born));
    let added = 0;
    for (const r of order) {
      const share = add === added ? 0 : Math.round((r.want * top) / r.max) - r.want;
      const part = add > 0 ? Math.min(share, add - added) : Math.max(share, add - added);
      out.set(r, r.want + part);
      added += part;
    }
    return out.set(order[0], Math.max(0, out.get(order[0])! + add - added));
  }
  if (!cur) return out;

  // rolling.go: grow the new one if there is room, otherwise shrink the old ones.
  if (cur.want > s.replicas) return out.set(cur, s.replicas);
  if (cur.want < s.replicas && total < top) return out.set(cur, Math.min(s.replicas, cur.want + top - total));
  const old = act.filter((r) => r !== cur).sort((a, b) => a.born - b.born);
  const least = s.replicas - max.unavailable;
  const spare = total - least - (cur.want - cur.ready);
  if (!old.length || spare <= 0) return out;
  let cleaned = 0;
  for (const r of old) {
    const n = Math.min(spare - cleaned, Math.max(0, r.want - r.ready));
    if (n > 0) out.set(r, r.want - n);
    cleaned += Math.max(0, n);
  }
  let down = sum(s.sets, (r) => r.ready) - least;
  for (const r of old) {
    const now = out.get(r) ?? r.want;
    const n = Math.min(now, down);
    if (n <= 0) continue;
    out.set(r, now - n);
    down -= n;
  }
  return out;
}

const RULES: Record<Who, (s: Records, max?: Limits) => Write[]> = {
  deployment(s, max = limits(s.replicas)) {
    const writes: Write[] = [];
    const top = s.replicas + max.surge;
    const resize = sizes(s, max);
    if (resize.size) {
      // All the sizes of one look are written together.
      const to = [...resize].map(([r, want]) => ({ image: r.image, want }));
      const moved = to.filter((x) => s.sets.find((r) => r.image === x.image)!.want !== x.want);
      const list = moved.map((x, i) => `web-${x.image} to ${x.want}${i ? "" : ` replica${x.want === 1 ? "" : "s"}`}`).join(", ");
      writes.push({
        who: "deployment", kind: "size", did: `set ${list}`, at: moved.map((x) => `want-${x.image}`).join(" "),
        apply: (q) => to.forEach((x) => Object.assign(q.sets.find((r) => r.image === x.image)!, { want: x.want, desired: q.replicas, max: top })),
      });
    } else if (!s.sets.some((r) => r.image === s.image) && !s.sets.some((r) => r.want && r.desired !== s.replicas)) {
      const want = Math.min(s.replicas, Math.max(0, top - sum(s.sets, (r) => r.want)));
      const { image } = s;
      writes.push({
        who: "deployment", kind: "make", did: `created ReplicaSet web-${image}, ${want} replica${want === 1 ? "" : "s"}`, at: `want-${image}`,
        apply: (q) => void q.sets.push({ image, want, ready: 0, desired: q.replicas, max: top, born: q.sets.length }),
      });
    }
    const ready = sum(s.sets, (r) => r.ready);
    if (s.seen !== s.generation || s.ready !== ready) {
      const { generation } = s;
      writes.push({
        who: "deployment", kind: "report", did: `reported ${ready} ready, generation ${generation} seen`, at: `${s.seen !== generation ? "seen" : ""} ${s.ready !== ready ? "ready" : ""}`.trim(),
        apply: (q) => void Object.assign(q, { seen: generation, ready }),
      });
    }
    return writes;
  },

  replicaset(s) {
    const writes: Write[] = [];
    for (const { image, want, ready } of s.sets) {
      const pods = active(s, image);
      for (let i = pods.length; i < want; i++) {
        const id = s.created + 1 + writes.filter((w) => w.kind === "create").length;
        writes.push({
          who: "replicaset", kind: "create", did: `created pod ${podName(id)}`, at: `pod-${id}`,
          apply: (q) => void q.pods.push({ id: ++q.created, image, node: "", ready: false, stopping: false }),
        });
      }
      // Without a node first, then not ready, then the newest.
      const victims = [...pods].sort((a, b) => +!!a.node - +!!b.node || +a.ready - +b.ready || b.id - a.id);
      for (const p of victims.slice(0, Math.max(0, pods.length - want))) {
        writes.push({ who: "replicaset", kind: "delete", did: `deleted pod ${podName(p.id)}`, at: `state-${p.id}`, apply: (q) => deletePod(q, p.id) });
      }
      const n = pods.filter((p) => p.ready).length;
      if (n !== ready) {
        writes.push({
          who: "replicaset", kind: "count", did: `counted ${n} ready in web-${image}`, at: `count-${image}`,
          apply: (q) => void (q.sets.find((r) => r.image === image)!.ready = n),
        });
      }
    }
    return writes;
  },

  scheduler: (s) =>
    s.pods
      .filter((p) => !p.node)
      .map((p) => ({ who: "scheduler", kind: "bind", did: `gave pod ${podName(p.id)} node-1`, at: `node-${p.id}`, apply: (q) => void (q.pods.find((x) => x.id === p.id)!.node = "node-1") })),

  kubelet: (s) => [
    ...s.pods
      .filter((p) => p.node && !p.ready && !p.stopping)
      .map((p): Write => ({ who: "kubelet", kind: "start", did: `started pod ${podName(p.id)}, Ready`, at: `state-${p.id}`, apply: (q) => void (q.pods.find((x) => x.id === p.id)!.ready = true) })),
    ...s.pods
      .filter((p) => p.stopping)
      .map((p): Write => ({ who: "kubelet", kind: "remove", did: `stopped pod ${podName(p.id)}`, at: "", apply: (q) => void (q.pods = q.pods.filter((x) => x.id !== p.id)) })),
  ],
};

/** The writes a component would make if it ran now, the next one first. */
export const undone = (s: Records, who: Who, max?: Limits): Write[] => RULES[who](s, max);

/** The next running component with something to write, after the one that wrote last. */
export function next(s: Records, on: ReadonlySet<Who>, last?: Who, max?: Limits): Write | undefined {
  const from = last ? WHO.indexOf(last) + 1 : 0;
  for (let i = 0; i < WHO.length; i++) {
    const who = WHO[(from + i) % WHO.length];
    const w = on.has(who) ? RULES[who](s, max)[0] : undefined;
    if (w) return w;
  }
}

/** Runs the components that are on until none has anything to write. */
export function settle(s: Records, on: ReadonlySet<Who>, max?: Limits, log: Write[] = []): Write[] {
  for (let i = 0; i < 1000; i++) {
    const w = next(s, on, log.at(-1)?.who, max);
    if (!w) return log;
    w.apply(s);
    log.push(w);
  }
  throw new Error("the loops never settle");
}

const s = (n: number) => (n === 1 ? "" : "s");
/** What is left undone, in a few words. */
export function summary(writes: Write[]): string {
  if (!writes.length) return "";
  const n = writes.filter((w) => w.kind === writes[0].kind).length;
  switch (writes[0].kind) {
    case "make": return writes[0].did.replace("created", "create").replace(/,.*/, "");
    case "size": return writes[0].did;
    case "report": return "report on the Deployment";
    case "create": return `create ${n} pod${s(n)}`;
    case "delete": return `delete ${n} pod${s(n)}`;
    case "count": return "count the ready pods";
    case "bind": return n === 1 ? "give 1 pod a node" : `give ${n} pods a node`;
    case "start": return `start ${n} pod${s(n)}`;
    case "remove": return `stop ${n} pod${s(n)}`;
  }
}
