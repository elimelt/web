// One etcd and two API servers in front of it, reduced to what decides the
// answer to a request: a log of numbered writes, how far etcd has cut it, and
// the ConfigMap events that the first server's watch cache still holds.
//
// The rules follow Kubernetes v1.38.0 and etcd 3.7.3:
//   update      storage/etcd3/store.go, registry/generic/registry/store.go
//   compaction  storage/etcd3/compact.go; mvcc/kvstore_txn.go, watcher_group.go
//   the cache   storage/cacher/watch_cache_history.go, store_snapshotter.go
// model.test.ts replays both recorded sessions through it (trace1.jsonl and
// trace2.jsonl) and compares every answer.

export type Data = Record<string, string>;
export type Who = "you" | "mira" | "plane" | "elsewhere";
export type EventType = "ADDED" | "MODIFIED" | "DELETED";
export type Server = "cache" | "etcd";

export interface Write {
  rev: number;
  t: number;
  who: Who;
  /** A ConfigMap in the reader's namespace, or "" for every other object. */
  name: string;
  type: EventType;
  data: Data;
  before: Data | null;
}

export interface Obj {
  name: string;
  rev: number;
  data: Data;
}

export interface Answer {
  code: number;
  /** The ERROR event's or the status's message. */
  message?: string;
  reason?: string;
  /** Set when a 200 response carried an ERROR event with this code. */
  errorEvent?: number;
  rv?: number;
  object?: Obj;
  items?: Obj[];
  events?: { type: EventType; name: string; rev: number; data: Data }[];
}

export const CONFLICT = (name: string): string =>
  `Operation cannot be fulfilled on configmaps "${name}": the object has been modified; please apply your changes to the latest version and try again`;
export const WATCH_TOO_OLD = "The resourceVersion for the provided watch is too old.";
export const LIST_TOO_OLD = "The resourceVersion for the provided list is too old.";

const FRESH = 75;
const MIN_CAPACITY = 100;
const MAX_CAPACITY = 102_400;

/** The ring buffer of recent events of one resource type (watch_cache_history.go). */
export class History {
  capacity = MIN_CAPACITY;
  events: { rev: number; t: number }[] = [];
  removed = false;
  listRev: number;

  constructor(listRev: number) {
    this.listRev = listRev;
  }

  private get full(): boolean {
    return this.events.length === this.capacity;
  }

  add(rev: number, t: number): void {
    const { events } = this;
    if (this.full && t - events[0].t < FRESH) {
      this.capacity = Math.min(this.capacity * 2, MAX_CAPACITY);
    } else if (this.full && t - events[events.length - this.capacity / 4].t > FRESH) {
      this.capacity = Math.max(this.capacity / 2, MIN_CAPACITY);
      events.splice(0, events.length - this.capacity);
    }
    if (this.full) {
      events.shift();
      this.removed = true;
    }
    events.push({ rev, t });
  }

  /** The oldest event a watch can still be given. */
  get oldest(): number {
    return this.removed ? this.events[0].rev : this.listRev + 1;
  }

  /** Exact lists lose the snapshots behind the buffer once it is full. */
  get snapshotFloor(): number {
    return this.full ? this.events[0].rev : 0;
  }
}

const same = (a: Data, b: Data): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

export class Cluster {
  rev: number;
  now = 0;
  log: Write[] = [];
  objects = new Map<string, Obj>();
  /** etcd answers for this revision and later. */
  compacted = 0;
  history: History;
  /** The compaction the cache has heard of; it asks every 15 seconds. */
  cacheCompacted = 0;
  private snapshotFloor = 0;

  constructor(rev: number) {
    this.rev = rev;
    this.history = new History(rev);
  }

  private commit(who: Who, name: string, type: EventType, data: Data, configMap: boolean): number {
    const before = this.objects.get(name)?.data ?? null;
    this.rev++;
    this.log.push({ rev: this.rev, t: this.now, who, name, type, data, before });
    if (name && type === "DELETED") this.objects.delete(name);
    else if (name) this.objects.set(name, { name, rev: this.rev, data });
    if (configMap) {
      this.history.add(this.rev, this.now);
      this.snapshotFloor = Math.max(this.snapshotFloor, this.history.snapshotFloor);
    }
    return this.rev;
  }

  /** A write to some other type: a Lease, an address record, the compactor's key. */
  bookkeeping(): number {
    return this.commit("plane", "", "MODIFIED", {}, false);
  }

  /** A ConfigMap write in another namespace. */
  elsewhere(): number {
    return this.commit("elsewhere", "", "MODIFIED", {}, true);
  }

  compact(rev: number): void {
    this.compacted = Math.max(this.compacted, rev);
  }

  get(name: string): Answer {
    const object = this.objects.get(name);
    if (!object) return { code: 404, reason: "NotFound", message: `configmaps "${name}" not found` };
    return { code: 200, rv: object.rev, object };
  }

  create(who: Who, name: string, data: Data): Answer {
    if (this.objects.has(name)) return { code: 409, reason: "AlreadyExists", message: `configmaps "${name}" already exists` };
    const rv = this.commit(who, name, "ADDED", { ...data }, true);
    return { code: 201, rv, object: this.objects.get(name) };
  }

  /** A whole object replaces the stored one. `rv` is the resourceVersion sent with it, if any. */
  update(who: Who, name: string, data: Data, rv: number | null): Answer {
    const now = this.objects.get(name);
    if (!now) return this.get(name);
    if (rv !== null && rv !== now.rev) return { code: 409, reason: "Conflict", message: CONFLICT(name) };
    // The same bytes again: the server answers without writing.
    if (!same(data, now.data)) this.commit(who, name, "MODIFIED", { ...data }, true);
    const object = this.objects.get(name)!;
    return { code: 200, rv: object.rev, object };
  }

  /** Only the changes are sent, and the server applies them to what it has. */
  patch(who: Who, name: string, set: Data, rv: number | null): Answer {
    const now = this.objects.get(name);
    return now ? this.update(who, name, { ...now.data, ...set }, rv) : this.get(name);
  }

  delete(who: Who, name: string): Answer {
    const now = this.objects.get(name);
    if (!now) return this.get(name);
    this.commit(who, name, "DELETED", now.data, true);
    return { code: 200, object: now };
  }

  /** The oldest position from which a watch can go on. */
  watchFloor(server: Server): number {
    return server === "cache" ? this.history.oldest - 1 : this.compacted - 1;
  }

  watch(server: Server, from: number): Answer {
    if (from < this.watchFloor(server)) {
      const message = server === "cache" ? `too old resource version: ${from} (${this.history.oldest - 1})` : WATCH_TOO_OLD;
      return { code: 200, errorEvent: 410, reason: "Expired", message };
    }
    const events = this.log.filter((w) => w.rev > from && w.name).map(({ type, name, rev, data }) => ({ type, name, rev, data }));
    return { code: 200, events };
  }

  /** `exact` asks for the collection as it stood at that revision. */
  list(server: Server, exact?: number): Answer {
    if (exact === undefined) return { code: 200, rv: this.rev, items: this.at(this.rev) };
    const snapshot = server === "cache" && exact >= Math.max(this.history.listRev, this.snapshotFloor, this.cacheCompacted);
    if (!snapshot && exact < this.compacted) return { code: 410, reason: "Expired", message: LIST_TOO_OLD };
    return { code: 200, rv: exact, items: this.at(exact) };
  }

  private at(rev: number): Obj[] {
    const state = new Map<string, Obj>();
    for (const w of this.log) {
      if (w.rev > rev || !w.name) continue;
      if (w.type === "DELETED") state.delete(w.name);
      else state.set(w.name, { name: w.name, rev: w.rev, data: w.data });
    }
    return [...state.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
  }
}

/** A cluster whose control plane keeps writing, compacting and polling while time passes. */
export class Living extends Cluster {
  private nextWrite = Infinity;
  private nextCompaction = Infinity;
  private nextPoll = Infinity;
  private noted = 0;

  /** `noted` is the revision that the compactor will cut to on its next run. */
  start(at: { write: number; compaction: number; poll: number; noted: number }): void {
    this.nextWrite = at.write;
    this.nextCompaction = at.compaction;
    this.nextPoll = at.poll;
    this.noted = at.noted;
  }

  pass(seconds: number): void {
    const until = this.now + seconds;
    for (;;) {
      const next = Math.min(this.nextWrite, this.nextCompaction, this.nextPoll);
      if (next > until) break;
      this.now = next;
      if (next === this.nextCompaction) {
        const cut = this.noted;
        this.noted = this.bookkeeping();
        this.compact(cut);
        this.nextCompaction += 20;
      } else if (next === this.nextWrite) {
        this.bookkeeping();
        this.nextWrite += 1.7;
      } else {
        this.cacheCompacted = this.compacted;
        this.nextPoll += 15;
      }
    }
    this.now = until;
  }
}

/** The recorded control plane 31 seconds in: revisions 227 to 251, etcd cut to 231. */
export function recorded(): Living {
  const c = new Living(226);
  c.now = 0.01;
  c.create("you", "demo", { log: "warn", limit: "10" });
  c.update("you", "demo", { log: "error", limit: "10" }, 227);
  c.create("you", "other", { log: "info" });
  c.update("you", "demo", { log: "info", limit: "10" }, 228);
  // 13 writes, the compactor's at 244, then six more before the next edit.
  const plane = (n: number, from: number, to: number) => {
    for (let i = 0; i < n; i++) {
      c.now = from + ((to - from) * i) / Math.max(1, n - 1);
      c.bookkeeping();
    }
  };
  plane(13, 6.55, 25);
  plane(1, 26.55, 26.55);
  c.compact(231);
  plane(3, 27, 28.5);
  plane(3, 29, 30);
  c.now = 30.6;
  c.update("you", "demo", { log: "debug", limit: "10" }, 230);
  c.start({ write: 32, compaction: 46.55, poll: 41, noted: 244 });
  return c;
}
