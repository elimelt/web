// Single-leader asynchronous replication with replication lag, free of the
// DOM: render.ts, client.ts and the tests run it.
//
// Each partition has one leader and its followers. A write goes to the
// partition's current leader, which appends it to its log at the next log
// sequence number (LSN), acknowledges it at once (asynchronous replication)
// and ships it to every follower; follower f applies it lag[f] ms later, in
// log order. Clients run their operations one at a time, in order. A read
// goes to the node the scenario names and returns the latest value of the key
// in the prefix of the log that node has applied.
//
// Session guarantees are enforced with tokens, as Terry et al. (1994) and
// Cosmos DB's session tokens do: a token is a log position (term, LSN) that
// the serving node must hold before it answers. The session keeps the newest
// position of each term (see addPos):
//   ryw  of its own writes to the partition;
//   mr   of the prefixes its reads of the partition saw;
//   cp   of the positions in the partition that anything the session has read
//        depends on (causal dependencies, carried with every write).
// A read whose tokens are not yet satisfied waits at the node. A token whose
// position the node's history shows belongs to another term names a write
// that failover discarded, and the read fails instead of answering.
//
// A crash of the leader drops every entry still in flight from it. After
// `timeout` ms the follower with the longest log becomes leader of the next
// term, and the other followers learn of it lag ms later and catch up from it.
//
// The anomaly checks at the end are written from the definitions (sets of
// writes observed), not from the tokens, so they test the mechanism.

export type Kind = "ryw" | "mr" | "cp";
export type Guarantees = Record<Kind, boolean>;
export const KINDS: Kind[] = ["ryw", "mr", "cp"];

export interface PartitionSpec {
  id: string;
  keys: string[];
  /** Nodes of the partition; the first is the initial leader. */
  nodes: string[];
  /** Replication lag of each follower, ms. */
  lag: Record<string, number>;
}

export interface OpSpec {
  t: number;
  client: string;
  kind: "w" | "r";
  key: string;
  value?: number;
  /** For a read, the node that serves it. */
  node?: string;
}

export interface Scenario {
  partitions: PartitionSpec[];
  ops: OpSpec[];
  crash?: { node: string; t: number; timeout: number };
  horizon: number;
  labels: Record<string, string>;
  intro: string;
}

export interface Pos {
  term: number;
  lsn: number;
}

export interface Entry {
  id: number;
  part: string;
  term: number;
  lsn: number;
  key: string;
  value: number;
  client: string;
  node: string;
  commit: number;
  /** Positions in other partitions this write causally depends on, the newest per term. */
  deps: Record<string, Pos[]>;
  /** Per follower: time applied, or null if it never arrived from this sender. */
  applied: Record<string, number | null>;
  /** Step at which each follower applied it (or, if lost, the crash step). */
  appliedStep: Record<string, number>;
  /** Per follower: which node sent it and when. */
  sent: Record<string, { from: string; t: number }>;
  step: number;
}

export interface Read {
  idx: number;
  client: string;
  key: string;
  part: string;
  node: string;
  start: number;
  startStep: number;
  tokens: { kind: Kind; pos: Pos }[];
  end: number | null;
  endStep: number;
  failed: boolean;
  /** Entry ids in the prefix the node had applied when it answered. */
  observed: number[];
  value: number | null;
}

export interface Step {
  t: number;
  text: string;
}

export interface Anomaly {
  kind: Kind | "lost";
  step: number;
  read?: number;
  entry?: number;
  text: string;
}

export interface Outcome {
  scenario: Scenario;
  g: Guarantees;
  entries: Entry[];
  reads: Read[];
  steps: Step[];
  crashStep: number | null;
  /** Leadership: node, partition, term, from time and step. */
  leaders: { node: string; part: string; term: number; from: number; step: number }[];
  /** When a follower learned of a new term (term, start LSN), and its step. */
  learned: { node: string; term: number; start: number; t: number; step: number }[];
  anomalies: Anomaly[];
}

// ------------------------------------------------------------------ presets

const ONE = (lag1: number, lag2: number): PartitionSpec[] => [
  { id: "p", keys: ["x"], nodes: ["L", "F1", "F2"], lag: { F1: lag1, F2: lag2 } },
];
const LABELS1 = { L: "leader", F1: "follower 1", F2: "follower 2" };

export const PRESETS: Record<string, Scenario> = {
  ryw: {
    partitions: ONE(6, 45),
    labels: LABELS1,
    horizon: 100,
    intro: "All three replicas hold x = 0. Follower 1 applies the leader's log 6 ms behind it, follower 2 45 ms behind.",
    ops: [
      { t: 10, client: "A", kind: "w", key: "x", value: 1 },
      { t: 30, client: "A", kind: "r", key: "x", node: "F2" },
      { t: 42, client: "B", kind: "r", key: "x", node: "F2" },
    ],
  },
  monotonic: {
    partitions: ONE(6, 45),
    labels: LABELS1,
    horizon: 100,
    intro: "All three replicas hold x = 0. Follower 1 applies the leader's log 6 ms behind it, follower 2 45 ms behind.",
    ops: [
      { t: 10, client: "A", kind: "w", key: "x", value: 1 },
      { t: 25, client: "B", kind: "r", key: "x", node: "F1" },
      { t: 40, client: "B", kind: "r", key: "x", node: "F2" },
    ],
  },
  prefix: {
    partitions: [
      { id: "1", keys: ["q"], nodes: ["L1", "F1"], lag: { F1: 60 } },
      { id: "2", keys: ["a"], nodes: ["L2", "F2"], lag: { F2: 8 } },
    ],
    labels: { L1: "P1 leader", F1: "P1 follower", L2: "P2 leader", F2: "P2 follower" },
    horizon: 100,
    intro: "Key q (a question) lives in partition P1, whose follower is 60 ms behind; key a (its answer) lives in P2, whose follower is 8 ms behind. Both start at 0.",
    ops: [
      { t: 10, client: "A", kind: "w", key: "q", value: 1 },
      { t: 20, client: "B", kind: "r", key: "q", node: "L1" },
      { t: 35, client: "B", kind: "w", key: "a", value: 1 },
      { t: 50, client: "C", kind: "r", key: "a", node: "F2" },
      { t: 65, client: "C", kind: "r", key: "q", node: "F1" },
    ],
  },
  failover: {
    partitions: ONE(6, 20),
    labels: LABELS1,
    horizon: 100,
    crash: { node: "L", t: 40, timeout: 25 },
    intro: "All three replicas hold x = 0. Follower 1 is 6 ms behind the leader, follower 2 20 ms behind. The leader will crash at 40 ms; failover waits 25 ms.",
    ops: [
      { t: 10, client: "A", kind: "w", key: "x", value: 1 },
      { t: 36, client: "A", kind: "w", key: "x", value: 2 },
      { t: 75, client: "B", kind: "w", key: "x", value: 3 },
      { t: 88, client: "A", kind: "r", key: "x", node: "F2" },
    ],
  },
};

export type PresetKey = keyof typeof PRESETS;
export const presetKey = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "ryw");

// ------------------------------------------------------------------ helpers

export const later = (a: Pos, b: Pos): boolean => a.term > b.term || (a.term === b.term && a.lsn > b.lsn);
/**
 * Adds a position to a token set that keeps the newest position of each term.
 * A node that holds (term, LSN) holds every earlier entry of that term, so one
 * position per term stands for all of them; entries of different terms are
 * checked separately, because failover can discard the older term's tail.
 */
const addPos = (set: Pos[] | undefined, p: Pos): Pos[] => {
  const out = (set ?? []).filter((q) => q.term !== p.term);
  const old = (set ?? []).find((q) => q.term === p.term);
  out.push(old && later(old, p) ? old : p);
  return out.sort((a, b) => a.term - b.term);
};
const posText = (p: Pos, terms: boolean): string => (terms ? `term ${p.term}, LSN ${p.lsn}` : `LSN ${p.lsn}`);
const valText = (key: string, v: number | null): string => `${key} = ${v ?? 0}`;

interface NodeState {
  part: string;
  log: Entry[];
  /** Start LSN of each term this node knows of. */
  terms: { term: number; start: number }[];
  alive: boolean;
}

interface Session {
  written: Record<string, Pos[]>;
  seen: Record<string, Pos[]>;
  deps: Record<string, Pos[]>;
  busyUntil: number;
}

type Ev =
  | { t: number; prio: number; seq: number; kind: "op"; op: OpSpec; idx: number }
  | { t: number; prio: number; seq: number; kind: "deliver"; node: string; entry: Entry; from: string; sent: number }
  | { t: number; prio: number; seq: number; kind: "crash"; node: string }
  | { t: number; prio: number; seq: number; kind: "promote"; part: string }
  | { t: number; prio: number; seq: number; kind: "learn"; node: string; term: number; start: number; leader: string };

/**
 * Runs a scenario with the given guarantees enforced. Everything the figure
 * shows comes from here.
 */
export function simulate(sc: Scenario, g: Guarantees): Outcome {
  const terms = !!sc.crash;
  const label = (n: string): string => sc.labels[n] ?? n;
  const Label = (n: string): string => label(n).charAt(0).toUpperCase() + label(n).slice(1);
  const partOfKey: Record<string, string> = {};
  const nodes: Record<string, NodeState> = {};
  const leader: Record<string, string> = {};
  const term: Record<string, number> = {};
  const lagOf: Record<string, number> = {};
  for (const p of sc.partitions) {
    for (const k of p.keys) partOfKey[k] = p.id;
    for (const n of p.nodes) nodes[n] = { part: p.id, log: [], terms: [{ term: 1, start: 1 }], alive: true };
    for (const [n, l] of Object.entries(p.lag)) lagOf[n] = l;
    leader[p.id] = p.nodes[0];
    term[p.id] = 1;
  }
  const out: Outcome = {
    scenario: sc,
    g,
    entries: [],
    reads: [],
    steps: [{ t: 0, text: sc.intro }],
    crashStep: null,
    leaders: sc.partitions.map((p) => ({ node: p.nodes[0], part: p.id, term: 1, from: 0, step: 0 })),
    learned: [],
    anomalies: [],
  };
  const sessions: Record<string, Session> = {};
  const sess = (c: string): Session => (sessions[c] ??= { written: {}, seen: {}, deps: {}, busyUntil: 0 });
  const queue: Ev[] = [];
  let seq = 0;
  const push = (e: Omit<Ev, "seq">) => {
    queue.push({ ...(e as Ev), seq: seq++ });
  };
  const step = (t: number, text: string): number => {
    out.steps.push({ t, text });
    return out.steps.length - 1;
  };

  // Operations of each client, in order; each is scheduled when the previous one completes.
  const byClient: Record<string, { op: OpSpec; idx: number }[]> = {};
  sc.ops.forEach((op, idx) => (byClient[op.client] ??= []).push({ op, idx }));
  const nextOf: Record<string, number> = {};
  const scheduleNext = (client: string, free: number) => {
    const list = byClient[client];
    const i = nextOf[client] ?? 0;
    if (i >= list.length) return;
    nextOf[client] = i + 1;
    const { op, idx } = list[i];
    push({ t: Math.max(op.t, free), prio: 3, kind: "op", op, idx });
  };
  for (const c of Object.keys(byClient)) scheduleNext(c, 0);
  if (sc.crash) push({ t: sc.crash.t, prio: 0, kind: "crash", node: sc.crash.node });

  const pending: Read[] = [];

  /** Is the token's position in this node's history: yes, not yet, or never (another term holds it). */
  const status = (n: NodeState, p: Pos): "ok" | "wait" | "lost" => {
    const e = n.log[p.lsn - 1];
    if (e) return e.term === p.term ? "ok" : "lost";
    let cover = 0;
    for (const ts of n.terms) if (ts.start <= p.lsn) cover = Math.max(cover, ts.term);
    return cover > p.term ? "lost" : "wait";
  };

  const prefixHead = (n: NodeState): Pos | undefined => {
    const e = n.log[n.log.length - 1];
    return e ? { term: e.term, lsn: e.lsn } : undefined;
  };

  /** Try to answer a read now; returns true if it completed (served or failed). */
  const tryRead = (r: Read, t: number, first: boolean): boolean => {
    const n = nodes[r.node];
    const where = label(r.node);
    if (!n.alive) {
      r.end = t;
      r.failed = true;
      r.startStep = r.endStep = step(t, `${r.client} reads ${r.key} at ${where}, which is down; the read fails.`);
      return true;
    }
    const st = r.tokens.map((tk) => status(n, tk.pos));
    if (st.includes("lost")) {
      const tk = r.tokens[st.indexOf("lost")];
      r.end = t;
      r.failed = true;
      const cur = n.terms[n.terms.length - 1];
      const why = `${first ? `${r.client} reads ${r.key} at ${where}${tokenText(r)}. ` : ""}${Label(r.node)} knows that term ${cur.term} began at LSN ${cur.start}, so the token names a write that no longer exists, and the read fails instead of answering.`;
      r.endStep = step(t, why);
      if (first) r.startStep = r.endStep;
      return true;
    }
    if (st.every((s) => s === "ok")) {
      r.end = t;
      r.observed = n.log.map((e) => e.id);
      let v: number | null = null;
      for (const e of n.log) if (e.key === r.key) v = e.value;
      r.value = v;
      const waited = r.end > r.start;
      const s = sess(r.client);
      const head = prefixHead(n);
      if (head) s.seen[r.part] = addPos(s.seen[r.part], head);
      for (const e of n.log) for (const [q, ps] of Object.entries(e.deps)) for (const p of ps) s.deps[q] = addPos(s.deps[q], p);
      const text = waited
        ? `${Label(r.node)} has now applied ${n.log.length === 1 ? "1 entry" : `${n.log.length} entries`}, which meets the token, and returns ${valText(r.key, v)} to ${r.client} after a ${r.end - r.start} ms wait.`
        : `${Label(r.node)} has already applied the token's position and returns ${valText(r.key, v)}.`;
      if (first) {
        r.startStep = r.endStep = step(
          t,
          r.tokens.length ? `${r.client} reads ${r.key} at ${where}${tokenText(r)}. ${text}` : `${r.client} reads ${r.key} at ${where}, which returns ${valText(r.key, v)}.`,
        );
      } else {
        r.endStep = step(t, text);
      }
      return true;
    }
    if (first) {
      const behind = r.tokens.filter((_, i) => st[i] !== "ok").map((tk) => posText(tk.pos, terms));
      r.startStep = step(
        t,
        `${r.client} reads ${r.key} at ${where}${tokenText(r)}. ${Label(r.node)} has applied ${n.log.length ? `up to ${posText(prefixHead(n)!, terms)}` : "nothing"}, short of ${behind.join(" and ")}, so the read waits.`,
      );
    }
    return false;
  };

  const tokenText = (r: Read): string => {
    if (!r.tokens.length) return "";
    const why: Record<Kind, string> = { ryw: "its own last write", mr: "what its last read saw", cp: "what the value it read depends on" };
    return ` with ${r.tokens.length === 1 ? "token" : "tokens"} ${r.tokens.map((tk) => `${posText(tk.pos, terms)} (${why[tk.kind]})`).join(" and ")}`;
  };

  const ship = (entry: Entry, from: string, t0: number) => {
    const p = sc.partitions.find((x) => x.id === entry.part)!;
    for (const f of p.nodes) {
      if (f === from || !nodes[f].alive) continue;
      push({ t: t0 + lagOf[f], prio: 1, kind: "deliver", node: f, entry, from, sent: t0 });
    }
  };

  const recheck = (node: string, t: number) => {
    for (let i = 0; i < pending.length; i++) {
      const r = pending[i];
      if (r.node !== node) continue;
      if (tryRead(r, t, false)) {
        pending.splice(i--, 1);
        sess(r.client).busyUntil = t;
        scheduleNext(r.client, t);
      }
    }
  };

  while (queue.length) {
    queue.sort((a, b) => a.t - b.t || a.prio - b.prio || a.seq - b.seq);
    const ev = queue.shift()!;
    if (ev.t > sc.horizon) break;
    const t = ev.t;
    if (ev.kind === "crash") {
      nodes[ev.node].alive = false;
      const part = nodes[ev.node].part;
      // Entries the crashed leader had not yet delivered are lost on the way.
      const lost: string[] = [];
      for (const q of queue) {
        if (q.kind === "deliver" && q.from === ev.node) lost.push(`LSN ${q.entry.lsn} (${q.entry.key} = ${q.entry.value}) to ${label(q.node)}`);
      }
      const s = step(
        t,
        `The leader crashes. Entries still in flight from it are lost: ${lost.length ? lost.join(", ") : "none"}.`,
      );
      out.crashStep = s;
      for (let i = 0; i < queue.length; i++) {
        const q = queue[i];
        if (q.kind === "deliver" && q.from === ev.node) {
          q.entry.applied[q.node] = null;
          q.entry.sent[q.node] = { from: q.from, t: q.sent };
          q.entry.appliedStep[q.node] = s;
          queue.splice(i--, 1);
        }
      }
      push({ t: t + sc.crash!.timeout, prio: 0, kind: "promote", part });
    } else if (ev.kind === "promote") {
      const p = sc.partitions.find((x) => x.id === ev.part)!;
      const alive = p.nodes.filter((n) => nodes[n].alive);
      let best = alive[0];
      for (const n of alive) if (nodes[n].log.length > nodes[best].log.length) best = n;
      term[p.id] += 1;
      leader[p.id] = best;
      const start = nodes[best].log.length + 1;
      nodes[best].terms.push({ term: term[p.id], start });
      const old = p.nodes[0];
      const oldLog = nodes[old].log;
      const keep = new Set(nodes[best].log.map((e) => e.id));
      const gone = oldLog.filter((e) => !keep.has(e.id));
      const s = step(
        t,
        `After the ${sc.crash!.timeout} ms timeout, ${label(best)}, the most up-to-date follower (${posText(prefixHead(nodes[best]) ?? { term: 1, lsn: 0 }, true)}), becomes leader of term ${term[p.id]}, whose first entry will be LSN ${start}.` +
          (gone.length ? ` Acknowledged ${gone.map((e) => `${e.key} = ${e.value}`).join(", ")} ${gone.length === 1 ? "is" : "are"} lost.` : ""),
      );
      out.leaders.push({ node: best, part: p.id, term: term[p.id], from: t, step: s });
      for (const e of gone) out.anomalies.push({ kind: "lost", step: s, entry: e.id, text: `acknowledged write ${e.key} = ${e.value} lost in failover` });
      for (const f of alive) {
        if (f === best) continue;
        push({ t: t + lagOf[f], prio: 2, kind: "learn", node: f, term: term[p.id], start, leader: best });
      }
      recheck(best, t);
    } else if (ev.kind === "learn") {
      const n = nodes[ev.node];
      n.terms.push({ term: ev.term, start: ev.start });
      // Catch up from the new leader: everything it has that this node lacks.
      const L = nodes[ev.leader].log;
      const missing = L.slice(n.log.length);
      for (const e of missing) push({ t, prio: 1, kind: "deliver", node: ev.node, entry: e, from: ev.leader, sent: t });
      out.learned.push({ node: ev.node, term: ev.term, start: ev.start, t, step: step(t, `${Label(ev.node)} learns that ${label(ev.leader)} leads term ${ev.term}, starting at LSN ${ev.start}, and replicates from it.`) });
      recheck(ev.node, t);
    } else if (ev.kind === "deliver") {
      const n = nodes[ev.node];
      if (!n.alive) continue;
      if (ev.entry.lsn !== n.log.length + 1) continue; // already has it, or out of order (does not occur)
      n.log.push(ev.entry);
      ev.entry.applied[ev.node] = t;
      ev.entry.sent[ev.node] = { from: ev.from, t: ev.sent };
      ev.entry.appliedStep[ev.node] = step(
        t,
        `${Label(ev.node)} applies ${posText(ev.entry, terms)} (${ev.entry.key} = ${ev.entry.value}), ${t - ev.entry.commit} ms after the commit.`,
      );
      recheck(ev.node, t);
    } else {
      const { op, idx } = ev;
      const part = partOfKey[op.key];
      const s = sess(op.client);
      if (op.kind === "w" && !nodes[leader[part]].alive) {
        // No leader until failover completes; the write waits for it.
        push({ t: sc.crash!.t + sc.crash!.timeout, prio: 3, kind: "op", op, idx });
      } else if (op.kind === "w") {
        const ln = leader[part];
        const n = nodes[ln];
        const deps: Record<string, Pos[]> = {};
        for (const q of new Set([...Object.keys(s.written), ...Object.keys(s.seen), ...Object.keys(s.deps)])) {
          if (q === part) continue;
          let d: Pos[] = [];
          for (const p of [...(s.written[q] ?? []), ...(s.seen[q] ?? []), ...(s.deps[q] ?? [])]) d = addPos(d, p);
          if (d.length) deps[q] = d;
        }
        const e: Entry = {
          id: out.entries.length,
          part,
          term: term[part],
          lsn: n.log.length + 1,
          key: op.key,
          value: op.value ?? 0,
          client: op.client,
          node: ln,
          commit: t,
          deps,
          applied: {},
          appliedStep: {},
          sent: {},
          step: 0,
        };
        out.entries.push(e);
        n.log.push(e);
        s.written[part] = addPos(s.written[part], { term: e.term, lsn: e.lsn });
        const depText = Object.keys(deps).length
          ? ` The write carries its dependency on ${Object.entries(deps).map(([q, ps]) => ps.map((p) => `P${q} ${posText(p, terms)}`).join(", ")).join(", ")}.`
          : "";
        e.step = step(t, `${op.client} writes ${op.key} = ${e.value} at ${label(ln)}, which appends it as ${posText(e, terms)} and acknowledges at once.${depText}`);
        ship(e, ln, t);
        s.busyUntil = t;
        scheduleNext(op.client, t);
      } else {
        const node = op.node!;
        const tokens: { kind: Kind; pos: Pos }[] = [];
        if (g.ryw) for (const pos of s.written[part] ?? []) tokens.push({ kind: "ryw", pos });
        if (g.mr) for (const pos of s.seen[part] ?? []) tokens.push({ kind: "mr", pos });
        if (g.cp) for (const pos of s.deps[part] ?? []) tokens.push({ kind: "cp", pos });
        // Every token is checked: a later position does not imply an earlier
        // one, since failover may have replaced the earlier entry. Only exact
        // repeats are dropped.
        const kept = tokens.filter((a, i) => !tokens.some((b, j) => j < i && b.pos.term === a.pos.term && b.pos.lsn === a.pos.lsn));
        const r: Read = {
          idx,
          client: op.client,
          key: op.key,
          part,
          node,
          start: t,
          startStep: 0,
          tokens: kept,
          end: null,
          endStep: 0,
          failed: false,
          observed: [],
          value: null,
        };
        out.reads.push(r);
        if (tryRead(r, t, true)) {
          s.busyUntil = t;
          scheduleNext(op.client, t);
        } else pending.push(r);
      }
    }
  }
  out.anomalies.push(...check(out));
  out.anomalies.sort((a, b) => a.step - b.step);
  for (const a of out.anomalies) {
    if (a.kind !== "lost") out.steps[a.step].text += ` This violates ${NAMES[a.kind]}: ${a.text}.`;
  }
  for (const r of out.reads) {
    if (r.end === null || r.failed || out.anomalies.some((a) => a.read === r.idx)) continue;
    const ls = out.leaders.filter((l) => l.part === r.part && l.from <= r.end!);
    const lead = ls[ls.length - 1];
    const committed = out.entries.filter((e) => e.part === r.part && e.term === lead.term && e.commit <= r.end! && e.node === lead.node);
    const fresh = committed.every((e) => r.observed.includes(e.id));
    if (!fresh) out.steps[r.endStep].text += ` The value is stale, which no session guarantee forbids here: ${r.client} has not written ${r.key} or read a newer value.`;
  }
  return out;
}

/**
 * The anomalies, from the definitions. Every served read observed a set of
 * writes (the prefix its node had applied):
 *   ryw  a write the same session made to the read's partition before the
 *        read is missing;
 *   mr   a write an earlier read of the session in the same partition
 *        observed is missing;
 *   cp   the session has observed a write that causally depends (session
 *        order and reads-from, transitively) on a write in another partition,
 *        and that write is missing from a read of its partition. Within one
 *        partition every node holds a prefix of one log, so the same pattern
 *        there is a monotonic reads violation.
 */
export function check(o: Outcome): Anomaly[] {
  const res: Anomaly[] = [];
  const byId = new Map(o.entries.map((e) => [e.id, e]));
  // Events in the order the simulation processed them (by step), which
  // respects each session's order: writes, and reads with what they observed.
  // The causal past of a write is every earlier write of its session and every
  // write its session observed before it, with their pasts.
  const past = new Map<number, Set<number>>();
  const events: { step: number; client: string; w?: number; obs?: number[] }[] = [];
  for (const e of o.entries) events.push({ step: e.step, client: e.client, w: e.id });
  for (const r of o.reads) if (r.end !== null && !r.failed) events.push({ step: r.endStep, client: r.client, obs: r.observed });
  events.sort((a, b) => a.step - b.step);
  const ctx: Record<string, Set<number>> = {};
  for (const ev of events) {
    const c = (ctx[ev.client] ??= new Set());
    if (ev.w !== undefined) {
      past.set(ev.w, new Set(c));
      c.add(ev.w);
    } else
      for (const id of ev.obs!) {
        c.add(id);
        for (const d of past.get(id) ?? []) c.add(d);
      }
  }
  const served = o.reads.filter((r) => r.end !== null && !r.failed).sort((a, b) => a.endStep - b.endStep);
  for (const r of served) {
    const obs = new Set(r.observed);
    const missing = (ids: Iterable<number>) => [...ids].filter((id) => byId.get(id)!.part === r.part && !obs.has(id));
    const desc = (ids: number[]) => ids.map((id) => `${byId.get(id)!.key} = ${byId.get(id)!.value}`).join(", ");
    const own = o.entries.filter((e) => e.client === r.client && e.step < r.startStep).map((e) => e.id);
    const m1 = missing(own);
    if (m1.length) res.push({ kind: "ryw", step: r.endStep, read: r.idx, text: `${r.client} does not see its own write ${desc(m1)}` });
    const before = served.filter((x) => x.client === r.client && x.part === r.part && x.endStep < r.endStep);
    const m2 = missing(new Set(before.flatMap((x) => x.observed)));
    if (m2.length) res.push({ kind: "mr", step: r.endStep, read: r.idx, text: `${r.client} saw ${desc(m2)} earlier and now does not` });
    const upto = served.filter((x) => x.client === r.client && x.endStep <= r.endStep);
    const deps = new Map<number, number>();
    for (const x of upto)
      for (const id of x.observed)
        for (const d of past.get(id) ?? []) if (byId.get(d)!.part !== byId.get(id)!.part && !deps.has(d)) deps.set(d, id);
    const m3 = missing(deps.keys());
    if (m3.length) {
      const by = [...new Set(m3.map((d) => deps.get(d)!))];
      res.push({ kind: "cp", step: r.endStep, read: r.idx, text: `${r.client} has seen ${desc(by)}, which depends on ${desc(m3)}, but not ${desc(m3)} itself` });
    }
  }
  return res;
}

export const NAMES: Record<Kind | "lost", string> = {
  ryw: "read your writes",
  mr: "monotonic reads",
  cp: "consistent prefix",
  lost: "lost write",
};

/** The step index current after a change of guarantees, keeping the same moment in time. */
export function sameMoment(prev: Outcome, prevStep: number, next: Outcome): number {
  if (prevStep >= prev.steps.length - 1) return next.steps.length - 1;
  const t = prev.steps[prevStep].t;
  let k = 0;
  for (let i = 0; i < next.steps.length; i++) if (next.steps[i].t <= t) k = i;
  return prevStep === 0 ? 0 : k;
}
