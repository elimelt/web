// The owner-gc-cascade figure's model: the API server's handling of a
// DELETE with a propagation policy, and the garbage collector's graph builder
// and attemptToDelete / attemptToOrphan workers, following
// pkg/controller/garbagecollector (garbagecollector.go, graph_builder.go,
// operations.go) at Kubernetes v1.38.0.
//
// Simplifications, all of them about timing rather than logic:
// - One worker drains both queues in the order items were added (the real
//   collector runs 20 workers per queue, so its requests interleave).
// - Informer events reach the graph builder at once, after each write.
// - Every object has at most one owner, and no other controller runs: the
//   Deployment and ReplicaSet controllers would recreate or adopt objects.
// Free of the DOM, so the build, the browser and the tests share it.

export type Kind = "Deployment" | "ReplicaSet" | "Pod";
export type Policy = "Background" | "Foreground" | "Orphan";
export type Actor = "you" | "apiserver" | "gc";

export const FG = "foregroundDeletion";
export const ORPHAN = "orphan";
/** A finalizer owned by a controller outside the figure; the reader removes it by hand. */
export const CUSTOM = "example.com/drain";

export interface Obj {
  id: string;
  kind: Kind;
  name: string;
  owner: string | null;
  /** blockOwnerDeletion on the owner reference. */
  block: boolean;
  finalizers: string[];
  /** metadata.deletionTimestamp is set. */
  deleting: boolean;
  gone: boolean;
}

export type Objs = Record<string, Obj>;

export interface Event {
  n: number;
  actor: Actor;
  /** An HTTP verb for a request; "removed" or "marked" for what the API server does on its own. */
  verb: "GET" | "DELETE" | "PATCH" | "removed" | "marked";
  target: string;
  text: string;
  /** Objects as they are after this event. */
  after: Objs;
}

export interface Sim {
  objs: Objs;
  log: Event[];
  /** The collector's absentOwnerCache and the nodes it has marked deletingDependents. */
  absent: string[];
  deletingDependents: string[];
}

const clone = (objs: Objs): Objs => Object.fromEntries(Object.entries(objs).map(([k, o]) => [k, { ...o, finalizers: [...o.finalizers] }]));

export const KIND_SHORT: Record<Kind, string> = { Deployment: "deploy", ReplicaSet: "rs", Pod: "pod" };
export const ref = (o: Obj): string => `${KIND_SHORT[o.kind]}/${o.name}`;

/** The tree the figure starts from: a Deployment, its current ReplicaSet with three pods, and an old ReplicaSet scaled to zero. */
export function initialObjs(): Objs {
  const list: Obj[] = [
    { id: "d", kind: "Deployment", name: "web", owner: null, block: false, finalizers: [], deleting: false, gone: false },
    { id: "r1", kind: "ReplicaSet", name: "web-7d4", owner: "d", block: true, finalizers: [], deleting: false, gone: false },
    { id: "r2", kind: "ReplicaSet", name: "web-5c9", owner: "d", block: true, finalizers: [], deleting: false, gone: false },
    { id: "p1", kind: "Pod", name: "web-7d4-a", owner: "r1", block: true, finalizers: [], deleting: false, gone: false },
    { id: "p2", kind: "Pod", name: "web-7d4-b", owner: "r1", block: true, finalizers: [], deleting: false, gone: false },
    { id: "p3", kind: "Pod", name: "web-7d4-c", owner: "r1", block: true, finalizers: [], deleting: false, gone: false },
  ];
  return Object.fromEntries(list.map((o) => [o.id, o]));
}

/** A ReplicaSet owning n pods, as in the recorded experiment (controllers-experiments/gc.go). */
export function replicaSetObjs(n: number): Objs {
  const objs: Objs = { rs: { id: "rs", kind: "ReplicaSet", name: "gc", owner: null, block: false, finalizers: [], deleting: false, gone: false } };
  for (let i = 0; i < n; i++) objs[`p${i}`] = { id: `p${i}`, kind: "Pod", name: `gc-${i}`, owner: "rs", block: true, finalizers: [], deleting: false, gone: false };
  return objs;
}

export const newSim = (objs: Objs = initialObjs()): Sim => ({ objs: clone(objs), log: [], absent: [], deletingDependents: [] });

/** A client-go workqueue: an item added while queued is dropped; one added while processing is re-queued when done. */
class Queue {
  items: string[] = [];
  dirty = new Set<string>();
  processing = new Set<string>();
  add(id: string, seq: Map<string, number>, clock: { t: number }) {
    if (this.dirty.has(id)) return;
    this.dirty.add(id);
    if (this.processing.has(id)) return;
    this.items.push(id);
    seq.set(this.key(id), clock.t++);
  }
  get(): string | undefined {
    const id = this.items.shift();
    if (id === undefined) return undefined;
    this.dirty.delete(id);
    this.processing.add(id);
    return id;
  }
  done(id: string, seq: Map<string, number>, clock: { t: number }) {
    this.processing.delete(id);
    if (this.dirty.has(id)) {
      this.items.push(id);
      seq.set(this.key(id), clock.t++);
    }
  }
  constructor(readonly name: string) {}
  key(id: string) {
    return `${this.name}:${id}`;
  }
}

const MAX_STEPS = 5000;

/** Runs one reader action and the collector to quiescence, returning the new simulation. */
export function act(
  sim: Sim,
  action: { type: "delete"; id: string; policy: Policy } | { type: "block"; id: string } | { type: "finalizer"; id: string },
): Sim {
  const objs = clone(sim.objs);
  const log = [...sim.log];
  const absent = new Set(sim.absent);
  const deletingDeps = new Set(sim.deletingDependents);
  const attemptToDelete = new Queue("d");
  const attemptToOrphan = new Queue("o");
  const seq = new Map<string, number>();
  const clock = { t: 0 };

  const emit = (actor: Actor, verb: Event["verb"], target: string, text: string) => {
    log.push({ n: log.length + 1, actor, verb, target, text, after: clone(objs) });
  };
  const live = (id: string) => objs[id] && !objs[id].gone;
  const dependents = (id: string) => Object.values(objs).filter((o) => !o.gone && o.owner === id);

  // ---- The graph builder, called with each change the informers deliver.
  const onRemoved = (o: Obj) => {
    deletingDeps.delete(o.id);
    const deps = dependents(o.id);
    if (deps.length) absent.add(o.id);
    for (const d of deps) attemptToDelete.add(d.id, seq, clock);
    if (o.owner && deletingDeps.has(o.owner) && live(o.owner)) attemptToDelete.add(o.owner, seq, clock);
  };
  const onUpdate = (before: Obj, o: Obj) => {
    const starts = (f: string) => o.deleting && o.finalizers.includes(f) && !(before.deleting && before.finalizers.includes(f));
    if (starts(ORPHAN)) {
      attemptToOrphan.add(o.id, seq, clock);
      return;
    }
    if (starts(FG)) {
      deletingDeps.add(o.id);
      for (const d of dependents(o.id)) attemptToDelete.add(d.id, seq, clock);
      attemptToDelete.add(o.id, seq, clock);
    }
    // addUnblockedOwnersToDeleteQueue: an owner waiting on this dependent is rechecked
    // when the reference is removed or stops blocking.
    if (before.owner && deletingDeps.has(before.owner) && before.block && (o.owner !== before.owner || !o.block)) {
      attemptToDelete.add(before.owner, seq, clock);
    }
  };

  // ---- The API server.
  const finish = (o: Obj) => {
    if (o.deleting && o.finalizers.length === 0 && !o.gone) {
      o.gone = true;
      emit("apiserver", "removed", o.id, `${ref(o)} removed (no finalizers left)`);
      onRemoved(o);
    }
  };
  const apiDelete = (actor: Actor, id: string, policy: Policy) => {
    const o = objs[id];
    emit(actor, "DELETE", id, `DELETE ${ref(o)}, ${policy}`);
    if (o.gone) return;
    const before = { ...o, finalizers: [...o.finalizers] };
    if (policy === "Foreground" && !o.finalizers.includes(FG)) o.finalizers.push(FG);
    if (policy === "Orphan" && !o.finalizers.includes(ORPHAN)) o.finalizers.push(ORPHAN);
    if (o.finalizers.length === 0) {
      o.deleting = true;
      o.gone = true;
      emit("apiserver", "removed", id, `${ref(o)} removed`);
      onRemoved(o);
      return;
    }
    o.deleting = true;
    emit("apiserver", "marked", id, `${ref(o)} terminating; finalizers ${o.finalizers.join(", ")}`);
    onUpdate(before, o);
  };
  const apiPatch = (actor: Actor, id: string, text: string, change: (o: Obj) => void) => {
    const o = objs[id];
    const before = { ...o, finalizers: [...o.finalizers] };
    change(o);
    emit(actor, "PATCH", id, text);
    onUpdate(before, o);
    finish(o);
  };
  const get = (id: string) => {
    emit("gc", "GET", id, `GET ${ref(objs[id])}`);
    return live(id) ? objs[id] : null;
  };

  // ---- The collector's workers.
  const removeFinalizer = (id: string, f: string) => {
    const o = get(id);
    if (!o || !o.finalizers.includes(f)) return;
    apiPatch("gc", id, `PATCH ${ref(o)}, remove finalizer ${f}`, (x) => {
      x.finalizers = x.finalizers.filter((y) => y !== f);
    });
  };

  const attemptToDeleteItem = (id: string) => {
    const node = objs[id];
    if (!node || node.gone) return;
    if (node.deleting && !deletingDeps.has(id)) return;
    const latest = get(id);
    if (!latest) return;
    if (deletingDeps.has(id)) {
      const blocking = dependents(id).filter((d) => d.block);
      if (blocking.length === 0) return removeFinalizer(id, FG);
      for (const d of blocking) if (!deletingDeps.has(d.id)) attemptToDelete.add(d.id, seq, clock);
      return;
    }
    if (!latest.owner) return;
    // classifyReferences / isDangling for the one owner reference.
    let state: "solid" | "dangling" | "waiting";
    if (absent.has(latest.owner)) state = "dangling";
    else {
      const owner = get(latest.owner);
      if (!owner) {
        absent.add(latest.owner);
        state = "dangling";
      } else state = owner.deleting && owner.finalizers.includes(FG) ? "waiting" : "solid";
    }
    if (state === "solid") return;
    if (state === "waiting" && dependents(id).length) {
      for (const d of dependents(id)) {
        if (deletingDeps.has(d.id)) {
          apiPatch("gc", d.id, `PATCH ${ref(d)}, blockOwnerDeletion=false`, (x) => {
            x.block = false;
          });
          break;
        }
      }
      return apiDelete("gc", id, "Foreground");
    }
    const policy: Policy = latest.finalizers.includes(ORPHAN) ? "Orphan" : latest.finalizers.includes(FG) ? "Foreground" : "Background";
    apiDelete("gc", id, policy);
  };

  const attemptToOrphanItem = (id: string) => {
    for (const d of dependents(id)) {
      apiPatch("gc", d.id, `PATCH ${ref(d)}, remove ownerReference`, (x) => {
        x.owner = null;
      });
    }
    removeFinalizer(id, ORPHAN);
  };

  // ---- The reader's action.
  const o = objs[action.id];
  if (action.type === "delete") {
    if (o && !o.gone && !o.deleting) apiDelete("you", action.id, action.policy);
  } else if (action.type === "block") {
    if (o && !o.gone && o.owner) {
      apiPatch("you", action.id, `PATCH ${ref(o)}, blockOwnerDeletion=${!o.block}`, (x) => {
        x.block = !x.block;
      });
    }
  } else if (o && !o.gone) {
    const has = o.finalizers.includes(CUSTOM);
    if (has || !o.deleting) {
      apiPatch("you", action.id, `PATCH ${ref(o)}, ${has ? "remove" : "add"} finalizer ${CUSTOM}`, (x) => {
        x.finalizers = has ? x.finalizers.filter((f) => f !== CUSTOM) : [...x.finalizers, CUSTOM];
      });
    }
  }

  for (let step = 0; step < MAX_STEPS; step++) {
    const d = attemptToDelete.items[0];
    const r = attemptToOrphan.items[0];
    if (d === undefined && r === undefined) break;
    const useDelete = r === undefined || (d !== undefined && seq.get(`d:${d}`)! < seq.get(`o:${r}`)!);
    if (useDelete) {
      const id = attemptToDelete.get()!;
      attemptToDeleteItem(id);
      attemptToDelete.done(id, seq, clock);
    } else {
      const id = attemptToOrphan.get()!;
      attemptToOrphanItem(id);
      attemptToOrphan.done(id, seq, clock);
    }
  }
  return { objs, log, absent: [...absent], deletingDependents: [...deletingDeps] };
}

/** Requests counted as the experiment counted them: by verb, with "rs " in front for the ReplicaSet. */
export function requestCounts(sim: Sim): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of sim.log) {
    if (e.verb === "removed" || e.verb === "marked") continue;
    const kind = sim.objs[e.target].kind;
    const key = kind === "Pod" ? e.verb : `rs ${e.verb}`;
    out[key] = (out[key] ?? 0) + 1;
  }
  return out;
}

/** What is waiting, and on what, once the collector is idle. */
export function stuck(sim: Sim): { id: string; on: string[] }[] {
  return Object.values(sim.objs)
    .filter((o) => !o.gone && o.deleting)
    .map((o) => ({
      id: o.id,
      on: o.finalizers.includes(FG)
        ? Object.values(sim.objs)
            .filter((d) => !d.gone && d.owner === o.id && d.block)
            .map((d) => d.id)
        : [],
    }));
}
