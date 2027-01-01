// Coordinator K and databases A, B, C commit one transaction. Everyone votes
// yes and nobody crashes. The network is cut once, at any moment and in any
// way: messages across the cut are lost, those inside a side still arrive, and
// then each side does what its protocol says when it takes the others for dead.
// cuts.py does the same with its own code; the tests compare every cell.

export type Proto = "2pc" | "3pc" | "paxos";
export type Outcome = "commit" | "abort" | "wait";
export type Kind = "ask" | "yes" | "vote" | "stored" | "ready" | "ack" | "commit";
export interface Msg {
  from: string;
  to: string;
  kind: Kind;
}

export const DBS = ["A", "B", "C"];
/** K's side of each cut; the other databases are on the other. */
export const SIDES = ["K", "KA", "KB", "KC", "KAB", "KAC", "KBC"];
export const other = (side: string): string => [...DBS].filter((d) => !side.includes(d)).join("");

/** The order in which the figure delivers messages: kind by kind, A before B before C. */
export const PHASES: { [p in Proto]: Kind[] } = {
  "2pc": ["ask", "yes", "commit"],
  "3pc": ["ask", "yes", "ready", "ack", "commit"],
  paxos: ["ask", "vote", "stored", "commit"],
};

interface Database {
  record: "new" | "yes" | "ready" | "commit";
  /** Paxos Commit: whose votes this database's acceptor has stored. */
  stored: Set<string>;
}

interface World {
  proto: Proto;
  k: "ask" | "ready" | "commit";
  /** Who has answered K's last question. */
  heard: Set<string>;
  db: Map<string, Database>;
  net: Msg[];
}

const start = (proto: Proto): World => ({
  proto,
  k: "ask",
  heard: new Set(),
  db: new Map(DBS.map((d) => [d, { record: "new", stored: new Set() }])),
  net: DBS.map((to) => ({ from: "K", to, kind: "ask" })),
});

const copy = (w: World): World => ({
  ...w,
  heard: new Set(w.heard),
  db: new Map([...w.db].map(([d, s]) => [d, { record: s.record, stored: new Set(s.stored) }])),
  net: [...w.net],
});

function store(w: World, at: string, vote: string): void {
  const s = w.db.get(at)!.stored;
  s.add(vote);
  if (s.size === DBS.length) w.net.push({ from: at, to: "K", kind: "stored" });
}

function deliver(w: World, m: Msg): void {
  w.net.splice(w.net.indexOf(m), 1);
  if (m.to === "K") {
    w.heard.add(m.from);
    // Paxos Commit needs two of the three acceptors, the others need every database.
    if (w.k === "commit" || w.heard.size < (w.proto === "paxos" ? 2 : 3)) return;
    w.k = w.proto === "3pc" && w.k === "ask" ? "ready" : "commit";
    w.heard.clear();
    for (const to of DBS) w.net.push({ from: "K", to, kind: w.k });
    return;
  }
  const me = w.db.get(m.to)!;
  if (m.kind === "vote") return store(w, m.to, m.from);
  if (m.kind === "ask") {
    me.record = "yes";
    if (w.proto !== "paxos") {
      w.net.push({ from: m.to, to: "K", kind: "yes" });
      return;
    }
    for (const to of DBS) if (to !== m.to) w.net.push({ from: m.to, to, kind: "vote" });
    return store(w, m.to, m.to);
  }
  me.record = m.kind === "ready" ? "ready" : "commit";
  if (m.kind === "ready") w.net.push({ from: m.to, to: "K", kind: "ack" });
}

/** "A", "A and B", "A, B and C". */
export const list = (names: string): string => [...names].join(", ").replace(/, ([^,]*)$/, " and $1");

export interface Side {
  outcome: Outcome;
  why: string;
}

function finish(world: World, side: string): Side {
  const w = copy(world);
  const inside = (m: Msg) => side.includes(m.from) && side.includes(m.to);
  for (let m = w.net.find(inside); m; m = w.net.find(inside)) deliver(w, m);
  const dbs = [...side].filter((p) => p !== "K").join("");
  const has = (r: string) => [...dbs].filter((d) => w.db.get(d)!.record === r).join("");
  const s = (names: string) => (names.length === 1 ? "has" : "have");

  if (side.includes("K") && w.k === "commit") {
    const why = { "2pc": "K has every vote", "3pc": "every database has said it is ready", paxos: "two databases have told K that they hold all three votes" };
    return { outcome: "commit", why: `${why[w.proto]}.` };
  }
  if (has("commit")) return { outcome: "commit", why: `${list(has("commit"))} ${s(has("commit"))} been told to commit.` };
  if (w.proto === "paxos") {
    if (dbs.length >= 2) {
      const stored = new Set([...dbs].flatMap((d) => [...w.db.get(d)!.stored]));
      const missing = DBS.filter((d) => !stored.has(d)).join("");
      if (!missing) return { outcome: "commit", why: `${list(dbs)} hold all three votes between them, and store each one again under a new number.` };
      const votes = missing.length === 1 ? `${missing}’s vote` : `the votes of ${list(missing)}`;
      return { outcome: "abort", why: `K can’t have counted ${votes}, since ${dbs.length === 2 ? "neither" : "none"} of them holds ${missing.length === 1 ? "it" : "them"}, and they store an abort in ${missing.length === 1 ? "its" : "their"} place.` };
    }
    if (has("new")) return { outcome: "abort", why: `${has("new")} hasn’t voted.` };
    return { outcome: "wait", why: dbs ? `${dbs} has voted, and the other two databases may be deciding without it.` : "K can reach no database." };
  }
  if (side.includes("K")) {
    if (w.k === "ready") return { outcome: "commit", why: `K has every vote, and treats ${list(other(side))} as crashed instead of waiting for ${other(side).length === 1 ? "its answer" : "their answers"}.` };
    const missing = DBS.filter((d) => !w.heard.has(d)).join("");
    return { outcome: "abort", why: `K never gets ${missing.length === 1 ? `${missing}’s vote` : `the votes of ${list(missing)}`}.` };
  }
  if (has("ready")) return { outcome: "commit", why: `${list(has("ready"))} ${s(has("ready"))} been told that every vote was yes.` };
  if (has("new")) return { outcome: "abort", why: `${list(has("new"))} ${s(has("new"))}n’t voted, so no machine can have committed.` };
  const voted = dbs.length === 1 ? `${dbs} has voted yes` : `${list(dbs)} have ${dbs.length === 2 ? "both" : "all"} voted yes`;
  if (w.proto === "2pc") return { outcome: "wait", why: `${voted}, and K may have decided either way.` };
  return { outcome: "abort", why: `${voted} but ${dbs.length === 1 ? "hasn’t" : `${dbs.length === 2 ? "neither" : "none"} has`} been told to get ready, so K can’t have committed.` };
}

export interface Moment {
  /** The delivery just before this moment; null at the very start. */
  last: Msg | null;
  /** For each cut of SIDES: K's side, then the others. */
  cuts: [Side, Side][];
}

export const split = ([a, b]: [Side, Side]): boolean => a.outcome !== b.outcome && a.outcome !== "wait" && b.outcome !== "wait";
export const waits = ([a, b]: [Side, Side]): boolean => a.outcome === "wait" || b.outcome === "wait";

export function moments(proto: Proto): Moment[] {
  const w = start(proto);
  const look = (last: Msg | null): Moment => ({ last, cuts: SIDES.map((k) => [finish(w, k), finish(w, other(k))]) });
  const out = [look(null)];
  for (const kind of PHASES[proto]) {
    const due = w.net.filter((m) => m.kind === kind).sort((a, b) => (a.from + a.to < b.from + b.to ? -1 : 1));
    for (const m of due) {
      deliver(w, m);
      out.push(look(m));
    }
  }
  return out;
}
