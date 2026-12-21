// A small model of etcd's multiversion store as kube-apiserver uses it.
//
// - One global revision counter. Every write (to any key, including writes the
//   figure does not show, such as Lease renewals) increments it, and the new
//   value is the written object's mod_revision, which the API server reports as
//   metadata.resourceVersion.
// - Each key keeps its versions; create_revision is the revision that created
//   the key and version counts writes since then.
// - An update with a resourceVersion precondition fails with 409 Conflict when
//   the key's mod_revision differs (OptimisticPut in the API server's etcd3
//   store: a transaction If mod_revision == rv Then put).
// - A watch from resourceVersion r is an etcd watch from revision r + 1 and
//   returns every event with a higher revision on the watched keys. etcd
//   cancels it as compacted when r + 1 < compact revision (watcher_group.go),
//   and the API server reports 410 Gone (reason Expired).
// - A list at an exact resourceVersion r is an etcd range at revision r, which
//   fails as compacted when r < compact revision (kvstore_txn.go).
// - Compaction to revision C removes every version older than C except the
//   newest version of each key at or below C, so the state at C and later
//   remains readable.
//
// It models etcd semantics only. The API server's watch cache keeps its own
// window of events, which the note discusses separately.

export interface Rec {
  rev: number;
  key: string;
  v: string;
  createRev: number;
  version: number;
  /** a write outside the watched namespace (Lease renewals, the compactor's key) */
  bg: boolean;
}

export interface Store {
  rev: number;
  compactRev: number;
  /** all retained versions, in revision order */
  recs: Rec[];
}

export type Op =
  | { op: "create"; key: string; v: string }
  | { op: "update"; key: string; v: string; rv?: number }
  | { op: "get"; key: string }
  | { op: "bg"; n: number; note?: string }
  | { op: "compact"; rev: number }
  | { op: "watch"; from: number }
  | { op: "list"; exact?: number };

export interface WatchEvent {
  type: "ADDED" | "MODIFIED";
  key: string;
  rv: number;
  v: string;
}

export interface Item {
  key: string;
  rv: number;
  v: string;
}

export interface Result {
  code: number;
  rv?: number;
  reason?: string;
  message?: string;
  events?: WatchEvent[];
  items?: Item[];
}

export const CONFLICT = (key: string) =>
  `Operation cannot be fulfilled on configmaps "${key}": the object has been modified; please apply your changes to the latest version and try again`;
export const WATCH_TOO_OLD = "The resourceVersion for the provided watch is too old.";
export const LIST_TOO_OLD = "The resourceVersion for the provided list is too old.";

export function empty(rev: number): Store {
  return { rev, compactRev: 0, recs: [] };
}

/** The newest version of every key at revision r (non-background keys only). */
export function stateAt(s: Store, r: number): Map<string, Rec> {
  const m = new Map<string, Rec>();
  for (const x of s.recs) if (x.rev <= r && !x.bg) m.set(x.key, x);
  return m;
}

function latest(s: Store, key: string): Rec | undefined {
  for (let i = s.recs.length - 1; i >= 0; i--) if (s.recs[i].key === key) return s.recs[i];
  return undefined;
}

function write(s: Store, key: string, v: string, bg: boolean): Store {
  const prev = latest(s, key);
  const rev = s.rev + 1;
  const rec: Rec = { rev, key, v, createRev: prev ? prev.createRev : rev, version: prev ? prev.version + 1 : 1, bg };
  return { ...s, rev, recs: [...s.recs, rec] };
}

export function apply(s: Store, o: Op): { store: Store; result: Result } {
  switch (o.op) {
    case "create": {
      if (latest(s, o.key)) return { store: s, result: { code: 409, reason: "AlreadyExists", message: `configmaps "${o.key}" already exists` } };
      const t = write(s, o.key, o.v, false);
      return { store: t, result: { code: 201, rv: t.rev } };
    }
    case "update": {
      const cur = latest(s, o.key);
      if (!cur) return { store: s, result: { code: 404, reason: "NotFound" } };
      if (o.rv !== undefined && o.rv !== cur.rev) return { store: s, result: { code: 409, reason: "Conflict", message: CONFLICT(o.key) } };
      const t = write(s, o.key, o.v, false);
      return { store: t, result: { code: 200, rv: t.rev } };
    }
    case "get": {
      const cur = latest(s, o.key);
      if (!cur) return { store: s, result: { code: 404, reason: "NotFound" } };
      return { store: s, result: { code: 200, rv: cur.rev, items: [{ key: cur.key, rv: cur.rev, v: cur.v }] } };
    }
    case "bg": {
      let t = s;
      for (let i = 0; i < o.n; i++) t = write(t, `bg-${t.rev + 1}`, "", true);
      return { store: t, result: { code: 200, rv: t.rev } };
    }
    case "compact": {
      if (o.rev > s.rev) throw new Error(`compact ${o.rev} beyond current revision ${s.rev}`);
      const newest = new Map<string, number>();
      for (const x of s.recs) if (x.rev <= o.rev) newest.set(x.key, x.rev);
      const recs = s.recs.filter((x) => x.rev >= o.rev || newest.get(x.key) === x.rev);
      return { store: { ...s, compactRev: Math.max(s.compactRev, o.rev), recs }, result: { code: 200, rv: s.rev } };
    }
    case "watch": {
      if (o.from + 1 < s.compactRev) return { store: s, result: { code: 410, reason: "Expired", message: WATCH_TOO_OLD } };
      const events: WatchEvent[] = s.recs
        .filter((x) => x.rev > o.from && !x.bg)
        .map((x) => ({ type: x.version === 1 ? "ADDED" : "MODIFIED", key: x.key, rv: x.rev, v: x.v }));
      return { store: s, result: { code: 200, events } };
    }
    case "list": {
      const at = o.exact ?? s.rev;
      if (at < s.compactRev) return { store: s, result: { code: 410, reason: "Expired", message: LIST_TOO_OLD } };
      const items = [...stateAt(s, at).values()].sort((a, b) => (a.key < b.key ? -1 : 1)).map((x) => ({ key: x.key, rv: x.rev, v: x.v }));
      return { store: s, result: { code: 200, rv: at, items } };
    }
  }
}

export interface Step {
  op: Op;
  /** who does it, as the figure labels it */
  actor: string;
  text: string;
  /** true when this step reproduces a step of the recorded trace */
  traced?: boolean;
}

export interface Preset {
  title: string;
  base: number;
  steps: Step[];
}

const A = "client A", B = "client B", W = "watcher", S = "API server";

// The first four writes are the recorded trace (trace1.jsonl): revisions 227 to 230 on a fresh
// control plane whose etcd stood at revision 226.
const firstWrites: Step[] = [
  { op: { op: "create", key: "demo", v: "1" }, actor: A, text: "creates ConfigMap demo", traced: true },
  { op: { op: "update", key: "demo", v: "2", rv: 227 }, actor: A, text: "updates demo, sending resourceVersion 227", traced: true },
  { op: { op: "create", key: "other", v: "1" }, actor: A, text: "creates ConfigMap other", traced: true },
  { op: { op: "update", key: "demo", v: "3", rv: 228 }, actor: A, text: "updates demo, sending resourceVersion 228", traced: true },
];

export const PRESETS: Record<string, Preset> = {
  occ: {
    title: "Optimistic concurrency",
    base: 226,
    steps: [
      ...firstWrites,
      { op: { op: "update", key: "demo", v: "4", rv: 228 }, actor: B, text: "updates demo from a copy it read at resourceVersion 228", traced: true },
      { op: { op: "get", key: "demo" }, actor: B, text: "reads demo again" },
      { op: { op: "update", key: "demo", v: "4", rv: 230 }, actor: B, text: "reapplies its change, sending resourceVersion 230" },
    ],
  },
  watch: {
    title: "Watch and resume",
    base: 226,
    steps: [
      ...firstWrites,
      { op: { op: "watch", from: 227 }, actor: W, text: "watches the namespace from resourceVersion 227", traced: true },
      { op: { op: "watch", from: 229 }, actor: W, text: "reconnects and resumes from resourceVersion 229", traced: true },
      { op: { op: "bg", n: 2, note: "Lease renewals" }, actor: S, text: "writes two Lease renewals in another namespace" },
      { op: { op: "update", key: "other", v: "2" }, actor: A, text: "updates other without a precondition" },
      { op: { op: "watch", from: 230 }, actor: W, text: "resumes from 230, the last revision it received" },
    ],
  },
  compaction: {
    title: "Compaction and 410 Gone",
    base: 226,
    steps: [
      ...firstWrites,
      { op: { op: "bg", n: 13, note: "API server writes" }, actor: S, text: "makes 13 writes outside the namespace (API server Leases)", traced: true },
      { op: { op: "bg", n: 1, note: "compact_rev_key" }, actor: S, text: "compactor records its revision in compact_rev_key", traced: true },
      { op: { op: "compact", rev: 231 }, actor: S, text: "compacts etcd to revision 231, recorded one interval earlier", traced: true },
      { op: { op: "bg", n: 6, note: "API server writes" }, actor: S, text: "makes 6 more writes outside the namespace", traced: true },
      { op: { op: "watch", from: 227 }, actor: W, text: "tries to resume from resourceVersion 227", traced: true },
      { op: { op: "list", exact: 228 }, actor: W, text: "lists at exactly resourceVersion 228", traced: true },
      { op: { op: "list" }, actor: W, text: "relists (a consistent read)", traced: true },
      { op: { op: "update", key: "demo", v: "5" }, actor: A, text: "updates demo", traced: true },
      { op: { op: "watch", from: 250 }, actor: W, text: "watches from the list's resourceVersion 250", traced: true },
    ],
  },
};

export interface Frame {
  store: Store;
  result: Result | null;
  step: Step | null;
}

/** Every state of a preset: frames[0] is before the first step, frames[k] after step k. */
export function run(p: Preset): Frame[] {
  const out: Frame[] = [{ store: empty(p.base), result: null, step: null }];
  let s = empty(p.base);
  for (const st of p.steps) {
    const { store, result } = apply(s, st.op);
    s = store;
    out.push({ store: s, result, step: st });
  }
  return out;
}

/** The highest revision a preset reaches, which fixes the width of its strip. */
export function maxRev(p: Preset): number {
  const f = run(p);
  return f[f.length - 1].store.rev;
}
