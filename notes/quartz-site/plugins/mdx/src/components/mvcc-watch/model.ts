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
//
// The figure is a lab on top of this store: it starts from the four writes of
// the recorded trace, and the reader adds writes, sends client B's update from
// its copy, drags the compaction point and the watcher's resourceVersion, and
// relists.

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

/** The recorded trace starts on a fresh control plane whose etcd stood at revision 226. */
export const LAB_BASE = 226;
/** The strip shows revisions 227 to 266; writes stop there. */
export const LAB_SPAN = 40;
export const LAB_TOP = LAB_BASE + LAB_SPAN;

/** The trace's first four writes (trace1.jsonl): revisions 227 to 230. */
export const TRACED_WRITES: Op[] = [
  { op: "create", key: "demo", v: "1" },
  { op: "update", key: "demo", v: "2", rv: 227 },
  { op: "create", key: "other", v: "1" },
  { op: "update", key: "demo", v: "3", rv: 228 },
];

export interface Lab {
  store: Store;
  /** The resourceVersion of client B's copy of demo. */
  bRv: number;
  /** The watcher's resourceVersion: it watches for every change after it. */
  watchFrom: number;
  /** The last request and its response, for the readout. */
  last: { who: string; what: string; result: Result; op: Op } | null;
  /** How many writes client A has made, for the values it writes. */
  n: number;
}

export type LabAction =
  | { type: "write"; key: "demo" | "other" }
  | { type: "lease" }
  | { type: "bUpdate" }
  | { type: "bRead" }
  | { type: "compact"; rev: number }
  | { type: "watch"; from: number }
  | { type: "relist" }
  | { type: "reset" };

export function labInitial(): Lab {
  let s = empty(LAB_BASE);
  for (const o of TRACED_WRITES) s = apply(s, o).store;
  // Client B read demo at 228, before A's second update; the watcher started from 227.
  return { store: s, bRv: 228, watchFrom: 227, last: null, n: 3 };
}

const latestRev = (s: Store, key: string): number => {
  for (let i = s.recs.length - 1; i >= 0; i--) if (s.recs[i].key === key) return s.recs[i].rev;
  return 0;
};

/** True while there is room on the strip for another write. */
export const canWrite = (lab: Lab): boolean => lab.store.rev < LAB_TOP;

/** The lowest revision compaction can move to: it never goes back. */
export const compactMin = (lab: Lab): number => Math.max(LAB_BASE + 1, lab.store.compactRev);

export function labAct(lab: Lab, a: LabAction): Lab {
  const run = (who: string, what: string, op: Op, patch: Partial<Lab> = {}): Lab => {
    const { store, result } = apply(lab.store, op);
    return { ...lab, store, ...patch, last: { who, what, result, op } };
  };
  switch (a.type) {
    case "write": {
      if (!canWrite(lab)) return lab;
      const n = lab.n + 1;
      const rv = latestRev(lab.store, a.key);
      const next = run("Client A", `updates ${a.key} from its current copy (resourceVersion ${rv})`, { op: "update", key: a.key, v: String(n), rv }, { n });
      return next;
    }
    case "lease":
      if (!canWrite(lab)) return lab;
      return run("API server", "renews a Lease in another namespace", { op: "bg", n: 1, note: "Lease renewal" });
    case "bUpdate": {
      if (!canWrite(lab)) return lab;
      const out = run("Client B", `updates demo from its copy at resourceVersion ${lab.bRv}`, { op: "update", key: "demo", v: "B", rv: lab.bRv });
      return out.last!.result.code === 200 ? { ...out, bRv: out.last!.result.rv! } : out;
    }
    case "bRead": {
      const out = run("Client B", "reads demo again", { op: "get", key: "demo" });
      return { ...out, bRv: out.last!.result.rv! };
    }
    case "compact": {
      const rev = Math.min(lab.store.rev, Math.max(compactMin(lab), Math.round(a.rev)));
      if (rev <= lab.store.compactRev) return lab;
      return run("API server", `compacts etcd to revision ${rev}`, { op: "compact", rev });
    }
    case "watch": {
      const from = Math.min(lab.store.rev, Math.max(LAB_BASE, Math.round(a.from)));
      return { ...lab, watchFrom: from };
    }
    case "relist": {
      const out = run("Watcher", "relists the namespace (a consistent read)", { op: "list" });
      return { ...out, watchFrom: out.last!.result.rv! };
    }
    case "reset":
      return labInitial();
  }
}

/** What the watcher receives from its resourceVersion: events, or 410 Gone. */
export const watchResult = (lab: Lab): Result => apply(lab.store, { op: "watch", from: lab.watchFrom }).result;
