// A five-server Raft simulation, message by message: the reference for the Logs figure. It follows Figure 2 of
// Ongaro and Ousterhout (2014): RequestVote and AppendEntries with their
// receiver rules, randomized election timeouts, the AppendEntries consistency
// check, and the rule that a leader commits only entries of its current term by
// counting replicas. Optional parts: the Pre-Vote phase of Ongaro's thesis
// (section 9.6), and an unsafe commit rule that counts replicas of entries
// from any term, for the Figure 8 counterexample.
//
// Everything is deterministic: time is a number of milliseconds, the only
// randomness comes from a seeded generator whose state lives in the Sim, and
// every operation returns a new Sim, so the page can step back and the tests
// can replay a schedule. No DOM access here.

export const N = 5;
export const MAJORITY = 3;
export const IDS = [0, 1, 2, 3, 4] as const;
export const name = (id: number): string => `S${id + 1}`;

export type Role = "follower" | "precandidate" | "candidate" | "leader";

/** A log entry. cmd identifies the client command; (term, cmd) identifies the entry. */
export interface Entry {
  term: number;
  cmd: string;
}

export type MsgType = "RequestVote" | "RequestVoteReply" | "PreVote" | "PreVoteReply" | "AppendEntries" | "AppendEntriesReply";

export interface Msg {
  id: number;
  from: number;
  to: number;
  type: MsgType;
  term: number;
  sentAt: number;
  due: number;
  // RequestVote, PreVote
  lastLogIndex?: number;
  lastLogTerm?: number;
  // replies to votes
  granted?: boolean;
  // AppendEntries
  prevIndex?: number;
  prevTerm?: number;
  entries?: Entry[];
  leaderCommit?: number;
  // AppendEntriesReply
  success?: boolean;
  matchIndex?: number;
}

export interface Server {
  id: number;
  // persistent state (survives a crash)
  term: number;
  votedFor: number | null;
  log: Entry[]; // log[i] is the entry at index i + 1
  // volatile state
  role: Role;
  alive: boolean;
  isolated: boolean;
  lead: number | null;
  commitIndex: number;
  lastApplied: number;
  votes: number[];
  nextIndex: number[];
  matchIndex: number[];
  electionDue: number;
  heartbeatDue: number;
  lastHeard: number; // last time an AppendEntries from a current leader arrived
}

export interface Opts {
  seed: number;
  preVote: boolean;
  unsafeCommit: boolean;
  electionMin: number;
  electionMax: number;
  heartbeat: number;
  delayMin: number;
  delayMax: number;
  maxEntries: number;
  /** Test-only mutant: grant votes without the up-to-date log check. */
  skipLogCheck?: boolean;
}

export const DEFAULTS: Opts = {
  seed: 1,
  preVote: false,
  unsafeCommit: false,
  electionMin: 150,
  electionMax: 300,
  heartbeat: 50,
  delayMin: 10,
  delayMax: 20,
  maxEntries: 1,
};

/** A record of one entry the simulation considers committed. */
export interface Commit {
  index: number;
  term: number;
  cmd: string;
  by: number; // the leader that committed it
  inTerm: number; // that leader's term
}

export interface Sim {
  opts: Opts;
  now: number;
  rng: number;
  servers: Server[];
  msgs: Msg[];
  nextId: number;
  nextCmd: number;
  /** leaders[term] = the server elected in that term */
  leaders: Record<string, number>;
  /** entries committed by leaders, in order */
  commits: Commit[];
  /** applied[i] = the entry each server applied at index i + 1 (null: not applied yet) */
  applied: (Entry | null)[][];
  violations: string[];
  last: string;
  sent: number;
  dropped: number;
}

// ------------------------------------------------------------ randomness

/** One draw from the Sim's Mulberry32 state, as in shared/random.ts. */
function rand(s: Sim): number {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s.rng ^ (s.rng >>> 15), 1 | s.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const randInt = (s: Sim, lo: number, hi: number): number => lo + Math.floor(rand(s) * (hi - lo + 1));
const timeout = (s: Sim): number => randInt(s, s.opts.electionMin, s.opts.electionMax);

// ------------------------------------------------------------ helpers

export const clone = (s: Sim): Sim => structuredClone(s);
const lastIndex = (v: Server): number => v.log.length;
const lastTerm = (v: Server): number => (v.log.length ? v.log[v.log.length - 1].term : 0);
const termAt = (v: Server, i: number): number => (i === 0 ? 0 : v.log[i - 1]?.term ?? -1);
export const sameEntry = (a: Entry | null | undefined, b: Entry | null | undefined): boolean =>
  !!a && !!b && a.term === b.term && a.cmd === b.cmd;

function server(id: number, now: number, due: number): Server {
  return {
    id,
    term: 0,
    votedFor: null,
    log: [],
    role: "follower",
    alive: true,
    isolated: false,
    lead: null,
    commitIndex: 0,
    lastApplied: 0,
    votes: [],
    nextIndex: [1, 1, 1, 1, 1],
    matchIndex: [0, 0, 0, 0, 0],
    electionDue: due,
    heartbeatDue: Infinity,
    lastHeard: -Infinity,
  };
}

export function initial(opts: Partial<Opts> = {}): Sim {
  const o = { ...DEFAULTS, ...opts };
  const s: Sim = {
    opts: o,
    now: 0,
    rng: o.seed >>> 0,
    servers: [],
    msgs: [],
    nextId: 1,
    nextCmd: 0,
    leaders: {},
    commits: [],
    applied: IDS.map(() => []),
    violations: [],
    last: "All servers start as followers in term 0 with empty logs.",
    sent: 0,
    dropped: 0,
  };
  for (const id of IDS) s.servers.push(server(id, 0, timeout(s)));
  return s;
}

function cmdName(k: number): string {
  // a, b, ..., z, aa, ab, ...
  let out = "";
  k += 1;
  while (k > 0) {
    const r = (k - 1) % 26;
    out = String.fromCharCode(97 + r) + out;
    k = Math.floor((k - 1) / 26);
  }
  return out;
}

function send(s: Sim, m: Omit<Msg, "id" | "sentAt" | "due">): void {
  const from = s.servers[m.from];
  if (!from.alive || from.isolated) {
    if (from.alive) s.dropped++;
    return;
  }
  s.sent++;
  s.msgs.push({ ...m, id: s.nextId++, sentAt: s.now, due: s.now + randInt(s, s.opts.delayMin, s.opts.delayMax) });
}

function majority(votes: number[]): boolean {
  return new Set(votes).size >= MAJORITY;
}

function becomeFollower(s: Sim, v: Server, term: number): void {
  const wasLeader = v.role === "leader";
  if (term > v.term) {
    v.term = term;
    v.votedFor = null;
  }
  v.role = "follower";
  v.votes = [];
  v.lead = null;
  v.heartbeatDue = Infinity;
  // Figure 2 restarts the election timer only on AppendEntries from the
  // current leader or on granting a vote; a former leader needs a timer.
  if (wasLeader) v.electionDue = s.now + timeout(s);
}

function apply(s: Sim, v: Server): void {
  while (v.lastApplied < v.commitIndex) {
    v.lastApplied++;
    const e = v.log[v.lastApplied - 1];
    s.applied[v.id][v.lastApplied - 1] = { term: e.term, cmd: e.cmd };
  }
}

function sendAppend(s: Sim, v: Server, to: number): void {
  const next = v.nextIndex[to];
  const prevIndex = next - 1;
  const entries = v.log.slice(prevIndex, prevIndex + s.opts.maxEntries).map((e) => ({ ...e }));
  send(s, {
    from: v.id,
    to,
    type: "AppendEntries",
    term: v.term,
    prevIndex,
    prevTerm: termAt(v, prevIndex),
    entries,
    leaderCommit: v.commitIndex,
  });
}

function broadcastAppend(s: Sim, v: Server): void {
  for (const id of IDS) if (id !== v.id) sendAppend(s, v, id);
  v.heartbeatDue = s.now + s.opts.heartbeat;
}

function becomeLeader(s: Sim, v: Server): void {
  v.role = "leader";
  v.lead = v.id;
  v.votes = [];
  v.nextIndex = IDS.map(() => lastIndex(v) + 1);
  v.matchIndex = IDS.map((id) => (id === v.id ? lastIndex(v) : 0));
  v.electionDue = Infinity;
  const prev = s.leaders[v.term];
  if (prev !== undefined && prev !== v.id) s.violations.push(`Election Safety: ${name(prev)} and ${name(v.id)} both leaders in term ${v.term}`);
  s.leaders[v.term] = v.id;
  broadcastAppend(s, v);
}

function startElection(s: Sim, v: Server): void {
  v.term += 1;
  v.votedFor = v.id;
  v.role = "candidate";
  v.lead = null;
  v.votes = [v.id];
  v.electionDue = s.now + timeout(s);
  for (const id of IDS)
    if (id !== v.id) send(s, { from: v.id, to: id, type: "RequestVote", term: v.term, lastLogIndex: lastIndex(v), lastLogTerm: lastTerm(v) });
}

function startPreVote(s: Sim, v: Server): void {
  v.role = "precandidate";
  v.lead = null;
  v.votes = [v.id];
  v.electionDue = s.now + timeout(s);
  for (const id of IDS)
    if (id !== v.id) send(s, { from: v.id, to: id, type: "PreVote", term: v.term + 1, lastLogIndex: lastIndex(v), lastLogTerm: lastTerm(v) });
}

/** The election timer of v fired (or the reader forced it). */
function electionTimeout(s: Sim, v: Server): void {
  if (!v.alive || v.role === "leader") return;
  if (s.opts.preVote) startPreVote(s, v);
  else startElection(s, v);
}

/** The commit rule. Returns true if commitIndex advanced. */
function advanceCommit(s: Sim, v: Server): void {
  for (let n = lastIndex(v); n > v.commitIndex; n--) {
    const count = IDS.filter((id) => (id === v.id ? lastIndex(v) : v.matchIndex[id]) >= n).length;
    if (count < MAJORITY) continue;
    if (!s.opts.unsafeCommit && v.log[n - 1].term !== v.term) continue;
    for (let i = v.commitIndex + 1; i <= n; i++) {
      const e = v.log[i - 1];
      s.commits.push({ index: i, term: e.term, cmd: e.cmd, by: v.id, inTerm: v.term });
    }
    v.commitIndex = n;
    apply(s, v);
    return;
  }
}

const upToDate = (v: Server, lastLogTerm: number, lastLogIndex: number): boolean =>
  lastLogTerm > lastTerm(v) || (lastLogTerm === lastTerm(v) && lastLogIndex >= lastIndex(v));

function receive(s: Sim, m: Msg): void {
  const v = s.servers[m.to];
  // A higher term in any message except a pre-vote request (and a granted
  // pre-vote reply, which carries the voter's own term) moves v to that term.
  if (m.term > v.term && m.type !== "PreVote" && !(m.type === "PreVoteReply" && m.granted)) {
    const was = v.role;
    becomeFollower(s, v, m.term);
    s.last = `${name(v.id)} sees term ${m.term} in a message from ${name(m.from)}${was === "follower" ? " and moves to it" : ` and steps down from ${was} to follower`}.`;
  }

  switch (m.type) {
    case "PreVote": {
      // Thesis 9.6: grant if the candidate's log is up to date and no leader
      // has been heard from for at least the minimum election timeout.
      const heard = v.role === "leader" || s.now - v.lastHeard < s.opts.electionMin;
      const granted = m.term > v.term && !heard && upToDate(v, m.lastLogTerm!, m.lastLogIndex!);
      send(s, { from: v.id, to: m.from, type: "PreVoteReply", term: granted ? m.term : v.term, granted });
      s.last = `${name(v.id)} ${granted ? "grants" : "refuses"} ${name(m.from)} a pre-vote for term ${m.term}.`;
      return;
    }
    case "PreVoteReply": {
      if (v.role !== "precandidate" || !m.granted || m.term !== v.term + 1) return;
      v.votes.push(m.from);
      s.last = `${name(v.id)} has ${new Set(v.votes).size} pre-votes.`;
      if (majority(v.votes)) {
        startElection(s, v);
        s.last = `${name(v.id)} has pre-votes from a majority and starts an election for term ${v.term}.`;
      }
      return;
    }
    case "RequestVote": {
      let granted = false;
      if (m.term === v.term && (v.votedFor === null || v.votedFor === m.from) && (s.opts.skipLogCheck || upToDate(v, m.lastLogTerm!, m.lastLogIndex!))) {
        granted = true;
        v.votedFor = m.from;
        v.electionDue = s.now + timeout(s);
      }
      send(s, { from: v.id, to: m.from, type: "RequestVoteReply", term: v.term, granted });
      s.last =
        m.term < v.term
          ? `${name(v.id)} rejects ${name(m.from)}'s vote request from stale term ${m.term}.`
          : granted
            ? `${name(v.id)} votes for ${name(m.from)} in term ${v.term}.`
            : `${name(v.id)} refuses ${name(m.from)} in term ${v.term} (${v.votedFor !== null && v.votedFor !== m.from ? `already voted for ${name(v.votedFor)}` : "its own log is more up to date"}).`;
      return;
    }
    case "RequestVoteReply": {
      if (v.role !== "candidate" || m.term !== v.term) return;
      if (m.granted) v.votes.push(m.from);
      s.last = `${name(v.id)} has ${new Set(v.votes).size} of ${MAJORITY} votes for term ${v.term}.`;
      if (majority(v.votes)) {
        becomeLeader(s, v);
        s.last = `${name(v.id)} wins term ${v.term} with votes from ${[...new Set(v.votes)].sort().map(name).join(", ")}.`;
      }
      return;
    }
    case "AppendEntries": {
      if (m.term < v.term) {
        send(s, { from: v.id, to: m.from, type: "AppendEntriesReply", term: v.term, success: false, matchIndex: 0, prevIndex: m.prevIndex });
        s.last = `${name(v.id)} rejects AppendEntries from ${name(m.from)}'s stale term ${m.term}.`;
        return;
      }
      if (v.role !== "follower") becomeFollower(s, v, m.term);
      v.lead = m.from;
      v.lastHeard = s.now;
      v.electionDue = s.now + timeout(s);
      const prev = m.prevIndex!;
      if (prev > lastIndex(v) || termAt(v, prev) !== m.prevTerm) {
        send(s, { from: v.id, to: m.from, type: "AppendEntriesReply", term: v.term, success: false, matchIndex: 0, prevIndex: prev });
        s.last = `${name(v.id)} fails the consistency check: it has no entry with term ${m.prevTerm} at index ${prev}.`;
        return;
      }
      const ents = m.entries!;
      let truncated = false;
      ents.forEach((e, k) => {
        const idx = prev + 1 + k;
        if (idx <= lastIndex(v) && v.log[idx - 1].term !== e.term) {
          v.log.length = idx - 1;
          truncated = true;
        }
        if (idx > lastIndex(v)) v.log.push({ ...e });
      });
      const lastNew = prev + ents.length;
      if (m.leaderCommit! > v.commitIndex) {
        v.commitIndex = Math.min(m.leaderCommit!, lastNew);
        apply(s, v);
      }
      send(s, { from: v.id, to: m.from, type: "AppendEntriesReply", term: v.term, success: true, matchIndex: lastNew, prevIndex: prev });
      s.last = ents.length
        ? `${name(v.id)} ${truncated ? "deletes a conflicting suffix and " : ""}stores ${ents.map((e) => `${e.cmd} (term ${e.term})`).join(", ")} at index ${prev + 1}.`
        : `${name(v.id)} accepts a heartbeat from ${name(m.from)}.`;
      return;
    }
    case "AppendEntriesReply": {
      if (v.role !== "leader" || m.term !== v.term) return;
      if (m.success) {
        v.matchIndex[m.from] = Math.max(v.matchIndex[m.from], m.matchIndex!);
        v.nextIndex[m.from] = Math.max(v.nextIndex[m.from], m.matchIndex! + 1);
        const before = v.commitIndex;
        advanceCommit(s, v);
        s.last =
          v.commitIndex > before
            ? `${name(v.id)} commits through index ${v.commitIndex}.`
            : `${name(m.from)} now matches ${name(v.id)} through index ${v.matchIndex[m.from]}.`;
        if (v.nextIndex[m.from] <= lastIndex(v)) sendAppend(s, v, m.from);
      } else if (v.nextIndex[m.from] === m.prevIndex! + 1 && m.prevIndex! > 0) {
        v.nextIndex[m.from] = m.prevIndex!;
        s.last = `${name(v.id)} backs up nextIndex for ${name(m.from)} to ${m.prevIndex} and retries.`;
        sendAppend(s, v, m.from);
      }
      return;
    }
  }
}

// ------------------------------------------------------------ safety checks

/**
 * Checks the safety properties of Figure 3 on the current state and on the
 * recorded history. Appends any new violation to s.violations.
 */
function check(s: Sim): void {
  const add = (text: string) => {
    if (!s.violations.includes(text)) s.violations.push(text);
  };
  // Log Matching: same index and term implies identical prefixes.
  for (const a of s.servers)
    for (const b of s.servers) {
      if (a.id >= b.id) continue;
      const n = Math.min(a.log.length, b.log.length);
      for (let i = n; i >= 1; i--) {
        if (a.log[i - 1].term === b.log[i - 1].term) {
          for (let j = 1; j <= i; j++)
            if (!sameEntry(a.log[j - 1], b.log[j - 1])) add(`Log Matching: ${name(a.id)} and ${name(b.id)} agree at index ${i} but differ at ${j}`);
          break;
        }
      }
    }
  // Leader Completeness: a leader of a later term holds every committed entry.
  for (const v of s.servers) {
    if (v.role !== "leader") continue;
    for (const c of s.commits)
      if (v.term > c.inTerm && !sameEntry(v.log[c.index - 1], c))
        add(`Leader Completeness: ${name(v.id)}, leader in term ${v.term}, lacks ${c.cmd} (index ${c.index}), committed in term ${c.inTerm}`);
  }
  // State Machine Safety: no two servers apply different entries at one index.
  const first: (Entry | null)[] = [];
  for (const id of IDS)
    s.applied[id].forEach((e, i) => {
      if (!e) return;
      if (!first[i]) first[i] = e;
      else if (!sameEntry(first[i], e)) add(`State Machine Safety: index ${i + 1} applied as ${first[i]!.cmd} and as ${e.cmd}`);
    });
}

export const safe = (s: Sim): boolean => s.violations.length === 0;

/** Which of the four properties have been violated so far. */
export function brokenProperties(s: Sim): Set<string> {
  return new Set(s.violations.map((v) => v.split(":")[0]));
}

export const PROPERTIES = ["Election Safety", "Log Matching", "Leader Completeness", "State Machine Safety"] as const;

// ------------------------------------------------------------ events

export type Action =
  | { type: "next" }
  | { type: "deliver"; id: number }
  | { type: "drop"; id: number }
  | { type: "timeout"; server: number }
  | { type: "crash"; server: number }
  | { type: "restart"; server: number }
  | { type: "isolate"; server: number }
  | { type: "heal"; server: number }
  | { type: "client"; server?: number };

/** The time and kind of the next timed event, or null if nothing is pending. */
export function nextEvent(s: Sim): { at: number; kind: "msg" | "election" | "heartbeat"; id: number } | null {
  let best: { at: number; kind: "msg" | "election" | "heartbeat"; id: number } | null = null;
  const consider = (at: number, kind: "msg" | "election" | "heartbeat", id: number) => {
    if (at === Infinity) return;
    if (!best || at < best.at) best = { at, kind, id };
  };
  for (const m of s.msgs) consider(m.due, "msg", m.id);
  for (const v of s.servers) {
    if (!v.alive) continue;
    if (v.role === "leader") consider(v.heartbeatDue, "heartbeat", v.id);
    else consider(v.electionDue, "election", v.id);
  }
  return best;
}

function deliver(s: Sim, id: number): void {
  const k = s.msgs.findIndex((m) => m.id === id);
  if (k < 0) return;
  const [m] = s.msgs.splice(k, 1);
  const to = s.servers[m.to];
  const from = s.servers[m.from];
  if (!to.alive || to.isolated || from.isolated) {
    s.dropped++;
    s.last = `${kindLabel(m)} from ${name(m.from)} to ${name(m.to)} is lost (${!to.alive ? `${name(m.to)} is down` : "partition"}).`;
    return;
  }
  receive(s, m);
}

/** Leader of the highest term among live servers that believe they lead. */
export function currentLeader(s: Sim): number | null {
  let best: Server | null = null;
  for (const v of s.servers) if (v.alive && v.role === "leader" && (!best || v.term > best.term)) best = v;
  return best ? best.id : null;
}

/** Applies one action to a copy of s and returns the copy. */
export function step(prev: Sim, a: Action): Sim {
  const s = clone(prev);
  switch (a.type) {
    case "next": {
      const ev = nextEvent(s);
      if (!ev) return prev;
      s.now = Math.max(s.now, ev.at);
      if (ev.kind === "msg") deliver(s, ev.id);
      else if (ev.kind === "heartbeat") {
        const v = s.servers[ev.id];
        broadcastAppend(s, v);
        s.last = `${name(v.id)} sends heartbeats (AppendEntries) for term ${v.term}.`;
      } else {
        const v = s.servers[ev.id];
        electionTimeout(s, v);
        s.last =
          v.role === "precandidate"
            ? `${name(v.id)}'s election timer fires; it asks for pre-votes for term ${v.term + 1}.`
            : `${name(v.id)}'s election timer fires; it becomes a candidate in term ${v.term} and votes for itself.`;
      }
      break;
    }
    case "deliver":
      deliver(s, a.id);
      break;
    case "drop": {
      const k = s.msgs.findIndex((m) => m.id === a.id);
      if (k >= 0) {
        const [m] = s.msgs.splice(k, 1);
        s.dropped++;
        s.last = `${kindLabel(m)} from ${name(m.from)} to ${name(m.to)} is lost.`;
      }
      break;
    }
    case "timeout": {
      const v = s.servers[a.server];
      if (!v.alive || v.role === "leader") return prev;
      electionTimeout(s, v);
      s.last =
        v.role === "precandidate"
          ? `${name(v.id)} times out and asks for pre-votes for term ${v.term + 1}.`
          : `${name(v.id)} times out, becomes a candidate in term ${v.term} and votes for itself.`;
      break;
    }
    case "crash": {
      const v = s.servers[a.server];
      if (!v.alive) return prev;
      v.alive = false;
      v.role = "follower";
      v.lead = null;
      v.votes = [];
      v.heartbeatDue = Infinity;
      v.electionDue = Infinity;
      s.last = `${name(v.id)} crashes. Its term, vote and log are on stable storage.`;
      break;
    }
    case "restart": {
      const v = s.servers[a.server];
      if (v.alive) return prev;
      v.alive = true;
      v.role = "follower";
      v.commitIndex = 0;
      v.lastApplied = 0;
      v.lastHeard = -Infinity;
      v.electionDue = s.now + timeout(s);
      s.last = `${name(v.id)} restarts as a follower in term ${v.term} with ${v.log.length} log entr${v.log.length === 1 ? "y" : "ies"}; commitIndex is volatile and starts at 0.`;
      break;
    }
    case "isolate":
      s.servers[a.server].isolated = true;
      s.last = `${name(a.server)} is partitioned from the other servers.`;
      break;
    case "heal":
      s.servers[a.server].isolated = false;
      s.last = `${name(a.server)} can reach the other servers again.`;
      break;
    case "client": {
      const id = a.server ?? currentLeader(s);
      if (id === null || id === undefined) return prev;
      const v = s.servers[id];
      if (!v.alive || v.role !== "leader") return prev;
      const cmd = cmdName(s.nextCmd++);
      v.log.push({ term: v.term, cmd });
      v.matchIndex[v.id] = lastIndex(v);
      for (const p of IDS) if (p !== v.id && v.nextIndex[p] === lastIndex(v)) sendAppend(s, v, p);
      s.last = `A client sends command ${cmd} to ${name(v.id)}, which appends it at index ${lastIndex(v)} in term ${v.term}.`;
      break;
    }
  }
  check(s);
  return s;
}

/** Runs step(next) until simulated time passes t or nothing is pending. */
export function runUntil(s: Sim, t: number, maxSteps = 100000): Sim {
  for (let i = 0; i < maxSteps; i++) {
    const ev = nextEvent(s);
    if (!ev || ev.at > t) break;
    s = step(s, { type: "next" });
  }
  return s;
}

export function kindLabel(m: Msg): string {
  switch (m.type) {
    case "RequestVote":
      return `RequestVote (term ${m.term})`;
    case "RequestVoteReply":
      return `vote ${m.granted ? "granted" : "refused"} (term ${m.term})`;
    case "PreVote":
      return `PreVote (term ${m.term})`;
    case "PreVoteReply":
      return `pre-vote ${m.granted ? "granted" : "refused"}`;
    case "AppendEntries":
      return m.entries!.length ? `AppendEntries [${m.entries!.map((e) => e.cmd).join(",")}] (term ${m.term})` : `heartbeat (term ${m.term})`;
    case "AppendEntriesReply":
      return `append ${m.success ? `ok, match ${m.matchIndex}` : "failed"} (term ${m.term})`;
  }
}

// ------------------------------------------------------------ scripted steps

/**
 * Delivers in-flight messages that satisfy deliverIf and drops those that
 * satisfy dropIf, oldest first, including messages sent as a result, until no
 * message satisfies either. Other messages stay in flight. Used by presets.
 */
export function settle(s: Sim, deliverIf: (m: Msg) => boolean, dropIf: (m: Msg) => boolean = () => false): Sim {
  for (let guard = 0; guard < 1000; guard++) {
    const m = [...s.msgs].sort((a, b) => a.id - b.id).find((x) => deliverIf(x) || dropIf(x));
    if (!m) return s;
    s = step(s, { type: deliverIf(m) ? "deliver" : "drop", id: m.id });
  }
  return s;
}

const between = (ids: number[]) => (m: Msg) => ids.includes(m.from) && ids.includes(m.to);
const isVote = (m: Msg) => m.type === "RequestVote" || m.type === "RequestVoteReply";
const isAppend = (m: Msg) => m.type === "AppendEntries" || m.type === "AppendEntriesReply";

export interface ScriptStep {
  label: string;
  run: (s: Sim) => Sim;
}

/**
 * The scenario of Figure 8 of the Raft paper. S1..S5 are ids 0..4. Entries:
 * a (term 1), b (term 2, from S1), c (term 3, from S5), d (term 4, from S1),
 * e (term 5, from S5).
 */
export function figure8Start(unsafeCommit: boolean): Sim {
  const s = initial({ seed: 8, unsafeCommit });
  for (const v of s.servers) {
    v.term = 2;
    v.votedFor = 0;
    v.log = [{ term: 1, cmd: "a" }];
    v.commitIndex = 1;
    v.lastApplied = 1;
    v.electionDue = Infinity;
    s.applied[v.id][0] = { term: 1, cmd: "a" };
  }
  s.commits.push({ index: 1, term: 1, cmd: "a", by: 0, inTerm: 1 });
  s.leaders = { "1": 0, "2": 0 };
  const l = s.servers[0];
  l.role = "leader";
  l.lead = 0;
  l.nextIndex = [2, 2, 2, 2, 2];
  l.matchIndex = [1, 1, 1, 1, 1];
  for (const v of s.servers) if (v.id !== 0) v.lead = 0;
  s.nextCmd = 1; // the next command is b
  s.last = "S1 leads term 2. Every server holds a (term 1), which is committed.";
  return s;
}

export const figure8Script: ScriptStep[] = [
  {
    label: "(a) S1, leader in term 2, appends b at index 2 and replicates it to S2 only.",
    run: (s) => {
      s = step(s, { type: "client", server: 0 });
      return settle(s, between([0, 1]), (m) => m.from === 0);
    },
  },
  {
    label: "(b) S1 crashes. S5 times out and is elected in term 3 with votes from S3, S4 and itself; S2 refuses because its log ends in term 2.",
    run: (s) => {
      s = step(s, { type: "crash", server: 0 });
      s = step(s, { type: "timeout", server: 4 });
      return settle(s, (m) => isVote(m) && m.to !== 0 && m.from !== 0, (m) => m.to === 0);
    },
  },
  {
    label: "(b) S5 accepts c at index 2 from a client, then crashes before sending it to anyone.",
    run: (s) => {
      s = step(s, { type: "client", server: 4 });
      s = step(s, { type: "crash", server: 4 });
      return settle(s, () => false, (m) => m.from === 4 || m.to === 4);
    },
  },
  {
    label: "(c) S1 restarts in term 2 and times out. Its election in term 3 fails: S3 and S4 already voted for S5 in term 3.",
    run: (s) => {
      s = step(s, { type: "restart", server: 0 });
      s = step(s, { type: "timeout", server: 0 });
      return settle(s, (m) => isVote(m) && m.to !== 4 && m.from !== 4, (m) => m.to === 4);
    },
  },
  {
    label: "(c) S1 times out again and is elected in term 4 with votes from S2, S3 and S4.",
    run: (s) => {
      s = step(s, { type: "timeout", server: 0 });
      return settle(s, (m) => isVote(m) && m.to !== 4 && m.from !== 4, (m) => m.to === 4 && isVote(m));
    },
  },
  {
    label: "(c) S1's AppendEntries reach S2 and S3. S3 fails the consistency check at index 2, S1 backs up and sends b, and b is now on S1, S2 and S3.",
    run: (s) => settle(s, (m) => isAppend(m) && between([0, 1, 2])(m), (m) => isAppend(m) && (m.to === 3 || m.to === 4)),
  },
  {
    label: "(c) S1 appends d (term 4) at index 3 and crashes before replicating it.",
    run: (s) => {
      s = step(s, { type: "client", server: 0 });
      s = step(s, { type: "crash", server: 0 });
      return settle(s, () => false, (m) => m.from === 0 || m.to === 0);
    },
  },
  {
    label: "(d) S5 restarts and times out twice; in term 5 it is elected by S2, S3 and S4, because its last entry (term 3) is newer than theirs.",
    run: (s) => {
      s = step(s, { type: "restart", server: 4 });
      s = step(s, { type: "timeout", server: 4 });
      s = settle(s, (m) => isVote(m) && m.to !== 0 && m.from !== 0, (m) => m.to === 0);
      s = step(s, { type: "timeout", server: 4 });
      return settle(s, (m) => isVote(m) && m.to !== 0 && m.from !== 0, (m) => m.to === 0 && isVote(m));
    },
  },
  {
    label: "(d) S5 replicates c to S2, S3 and S4, overwriting b at index 2 on S2 and S3.",
    run: (s) => settle(s, (m) => isAppend(m) && m.to !== 0 && m.from !== 0, (m) => m.to === 0),
  },
  {
    label: "S5 appends e (term 5) and replicates it; once e is on a majority, S5 commits it and, with it, c at index 2.",
    run: (s) => {
      s = step(s, { type: "client", server: 4 });
      return settle(s, (m) => isAppend(m) && m.to !== 0 && m.from !== 0, (m) => m.to === 0);
    },
  },
];

// ------------------------------------------------------------ presets

export type PresetKey = "election" | "figure8" | "partition";

export const startPreset = (p: unknown): PresetKey => (p === "figure8" || p === "partition" ? p : "election");

/** The state a free-running preset starts from. */
export function freeStart(key: "election" | "partition", preVote: boolean): Sim {
  if (key === "election") return initial({ seed: 3 });
  // A settled cluster with one committed entry, then S5 is cut off.
  let s = initial({ seed: 5, preVote });
  s = runUntil(s, 400);
  s = step(s, { type: "client" });
  s = runUntil(s, s.now + 120);
  const leader = currentLeader(s);
  const victim = leader === 4 ? 3 : 4;
  s = step(s, { type: "isolate", server: victim });
  s.last = `${name(victim)}, a follower, is partitioned from the other four servers.`;
  return s;
}
