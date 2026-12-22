// The vacuum horizon figure's model: a simulation of PostgreSQL's removal
// horizon (ComputeXidHorizons in procarray.c) and of HOT pruning, over one
// frequently updated row and the reader's sessions.
//
// Time runs in whole ticks. An updater session updates the row every
// UPDATE_EVERY ticks, each update its own transaction that commits at once.
// Each other session has a database (the updater's or another), an isolation
// level, and times at which it begins, runs its first statement, optionally
// writes (and so is assigned a transaction id), and ends.
//
// Within one tick, events happen in this order:
//   1. sessions whose end is this tick end (they hold nothing from here on);
//   2. sessions whose write is this tick are assigned an xid, in lane order;
//   3. the updater's update: it is assigned an xid, prunes the page it will
//      write to, inserts the new version (on the same page if a slot is free,
//      a HOT update; otherwise on the last page or a new one) and commits;
//   4. REPEATABLE READ sessions whose first statement is this tick take their
//      snapshot;
//   5. VACUUM, if it runs this tick.
// BEGIN alone takes no snapshot and no xid, as in PostgreSQL.
//
// The horizon for the updater's database is the smallest of: the next xid to
// be assigned; the xid of every session in that database holding one; and
// the snapshot xmin of every REPEATABLE READ session in that database holding
// a snapshot. A snapshot's xmin is the smallest xid running anywhere on the
// server when it is taken (or the next xid if none is). READ COMMITTED takes
// a snapshot per statement and holds none between statements. A dead version
// can be removed when the xid that replaced it is below the horizon.

export const T = 100;
export const UPDATE_EVERY = 4;
export const PAGE_SLOTS = 4;
export const FIRST_XID = 100;

export type Level = "rc" | "rr";
export type Db = "same" | "other";

export interface Session {
  level: Level;
  db: Db;
  begin: number;
  /** First statement: a REPEATABLE READ snapshot is taken here. */
  query: number;
  /** When it writes and is assigned an xid, or null if it never writes. */
  write: number | null;
  end: number;
}

export interface Version {
  /** v0 is the row as it was before the first update. */
  n: number;
  xmin: number;
  /** The updater xid that replaced it, or null for the live version. */
  xmax: number | null;
  page: number;
  /** Tick at which pruning removed it, if it was. */
  prunedAt: number | null;
  /** Tick of the update that replaced it. */
  replacedAt: number | null;
}

export interface Holder {
  /** Session index, or -1 for "nobody: the next xid". */
  session: number;
  kind: "xid" | "snapshot" | "next";
}

export interface Outcome {
  /** The horizon VACUUM uses, and which session sets it. */
  horizon: number;
  holder: Holder;
  /** The tick at which the horizon xid was assigned (or VACUUM's tick for the next xid). */
  horizonTick: number;
  versions: Version[];
  pages: number;
  removable: number;
  pinned: number;
  pruned: number;
  hot: number;
  nonHot: number;
  /** Tick, xid and horizon of every update up to VACUUM. */
  updates: { tick: number; xid: number; horizon: number; hot: boolean }[];
  /** Session xids and snapshot xmins, null when not taken. */
  xids: (number | null)[];
  xmins: (number | null)[];
}

export const updateTicks = (): number[] => Array.from({ length: Math.floor(T / UPDATE_EVERY) }, (_, i) => (i + 1) * UPDATE_EVERY).filter((t) => t <= T);

/** The first statement: a write before the query is the first statement. */
export const firstStatement = (s: Session): number => (s.write === null ? s.query : Math.min(s.query, s.write));

/** Runs the timeline up to and including VACUUM at tick `vacuum`. */
export function simulate(sessions: Session[], vacuum: number): Outcome {
  let next = FIRST_XID;
  const xidTick = new Map<number, number>();
  const xids: (number | null)[] = sessions.map(() => null);
  const xmins: (number | null)[] = sessions.map(() => null);
  const ended = sessions.map(() => false);
  const versions: Version[] = [{ n: 0, xmin: FIRST_XID - 1, xmax: null, page: 0, prunedAt: null, replacedAt: null }];
  let pages = 1;
  const updates: Outcome["updates"] = [];
  const upd = new Set(updateTicks());

  const horizon = (): { h: number; holder: Holder } => {
    let h = next;
    let holder: Holder = { session: -1, kind: "next" };
    sessions.forEach((s, i) => {
      if (ended[i] || s.db !== "same") return;
      const x = xids[i];
      if (x !== null && x < h) {
        h = x;
        holder = { session: i, kind: "xid" };
      }
      const m = xmins[i];
      if (s.level === "rr" && m !== null && m < h) {
        h = m;
        holder = { session: i, kind: "snapshot" };
      }
    });
    return { h, holder };
  };
  const prune = (page: number, h: number, t: number) => {
    for (const v of versions) if (v.page === page && v.prunedAt === null && v.xmax !== null && v.xmax < h) v.prunedAt = t;
  };
  const used = (page: number) => versions.filter((v) => v.page === page && v.prunedAt === null).length;

  for (let t = 0; t <= vacuum; t++) {
    sessions.forEach((s, i) => {
      if (s.end === t) ended[i] = true;
    });
    sessions.forEach((s, i) => {
      if (!ended[i] && s.write === t) {
        xids[i] = next;
        xidTick.set(next, t);
        next++;
      }
    });
    if (upd.has(t)) {
      const x = next++;
      xidTick.set(x, t);
      const { h } = horizon();
      const live = versions[versions.length - 1];
      prune(live.page, h, t);
      let page = live.page;
      let hot = true;
      if (used(page) >= PAGE_SLOTS) {
        hot = false;
        page = pages - 1;
        if (page !== live.page) prune(page, h, t);
        if (used(page) >= PAGE_SLOTS) page = pages++;
      }
      live.xmax = x;
      live.replacedAt = t;
      versions.push({ n: versions.length, xmin: x, xmax: null, page, prunedAt: null, replacedAt: null });
      updates.push({ tick: t, xid: x, horizon: h, hot });
    }
    sessions.forEach((s, i) => {
      if (!ended[i] && s.level === "rr" && firstStatement(s) === t && xmins[i] === null) {
        let m = next;
        sessions.forEach((o, j) => {
          const x = xids[j];
          if (!ended[j] && x !== null && x < m) m = x;
        });
        xmins[i] = m;
      }
    });
  }
  const { h, holder } = horizon();
  const dead = versions.filter((v) => v.xmax !== null && v.prunedAt === null);
  return {
    horizon: h,
    holder,
    horizonTick: xidTick.get(h) ?? vacuum,
    versions,
    pages,
    removable: dead.filter((v) => v.xmax! < h).length,
    pinned: dead.filter((v) => v.xmax! >= h).length,
    pruned: versions.filter((v) => v.prunedAt !== null).length,
    hot: updates.filter((u) => u.hot).length,
    nonHot: updates.filter((u) => !u.hot).length,
    updates,
    xids,
    xmins,
  };
}

/** Keeps a session's times ordered and inside the timeline after the reader moves one handle. */
export function clampSession(s: Session, handle: "begin" | "query" | "write" | "end", value: number): Session {
  const v = Math.max(0, Math.min(T, Math.round(value)));
  const out = { ...s };
  if (handle === "begin") out.begin = Math.min(v, s.query, s.write ?? T, s.end - 1);
  if (handle === "end") out.end = Math.max(v, s.query + 1, (s.write ?? 0) + 1, s.begin + 1);
  if (handle === "query") out.query = Math.max(s.begin, Math.min(v, s.end - 1));
  if (handle === "write") out.write = Math.max(s.begin, Math.min(v, s.end - 1));
  return out;
}
