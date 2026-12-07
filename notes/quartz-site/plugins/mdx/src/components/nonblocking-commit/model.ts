// Three atomic commit protocols run side by side under one failure schedule:
// two-phase commit with the cooperative termination protocol (Bernstein,
// Hadzilacos and Goodman 1987, section 7.4), three-phase commit with its
// termination protocol and election of a new coordinator (BHG section 7.5,
// after Skeen 1981), and Paxos Commit with 2F + 1 acceptors (Gray and Lamport
// 2006). Every process is a small state machine; messages, timeouts, crashes
// and partitions are simulated in discrete rounds. A message sent in round r
// arrives in round r + d, where d is 1 in the figure and drawn from 1..maxDelay
// in the experiments. Timeouts are long enough that, when nothing is cut, a
// timeout means a crash (the failure model 3PC assumes).
//
// A failure fires immediately after a chosen node's k-th send (k = 0 means
// before anything is sent). It crashes a set of hosts, or splits the hosts
// into two sides; messages crossing the split are lost, including those
// already in flight. Crashed hosts don't recover within the run.
//
// The run ends when no message is in flight and no timer is set. Then each
// participant is committed, aborted, blocked (up and undecided) or down.
// A run violates agreement when two processes decided differently.

export type Proto = "2pc" | "3pc" | "paxos";
export const PROTOS: Proto[] = ["2pc", "3pc", "paxos"];
export type Decision = "commit" | "abort";

export interface Fault {
  /** The failure fires right after this node's k-th send. */
  node: string;
  after: number;
  crash?: string[];
  /** One side of a partition; every other host is on the other side. */
  side?: string[];
}

export interface Options {
  n?: number;
  /** Paxos Commit: tolerate F acceptor failures with 2F + 1 acceptors. */
  f?: number;
  faults?: Fault[];
  /** Participants (1-based) that vote no. */
  voteNo?: number[];
  maxDelay?: number;
  seed?: number;
  maxRounds?: number;
}

export interface Msg {
  seq: number;
  from: string;
  to: string;
  kind: string;
  body: Record<string, unknown>;
  at: number;
}

export interface PartView {
  id: string;
  up: boolean;
  state: string;
  decision: Decision | null;
}

export type Verdict = "commit" | "abort" | "blocked" | "violation";

export interface Result {
  proto: Proto;
  parts: PartView[];
  /** Decisions of every process that decided, participants and coordinators. */
  decisions: Record<string, Decision>;
  verdict: Verdict;
  blocked: string[];
  messages: number;
  forced: number;
  rounds: number;
  /** Label of each send by the node a fault is attached to, in order. */
  sends: Record<string, string[]>;
  history: string[];
}

// ---------------------------------------------------------------------------
// The engine.

interface Node {
  id: string;
  host: string;
  timer: number | null;
  futile: number;
  s: any;
}

const MAX_FUTILE = 3;

export class Sim {
  readonly n: number;
  readonly f: number;
  readonly parts: string[];
  readonly proto: Proto;
  nodes = new Map<string, Node>();
  hosts = new Map<string, string[]>();
  down = new Set<string>();
  side: Set<string> | null = null;
  queue: Msg[] = [];
  seq = 0;
  round = 0;
  messages = 0;
  forced = 0;
  sendCount = new Map<string, number>();
  sendLabels = new Map<string, string[]>();
  history: string[] = [];
  faults: Fault[];
  firedFaults = new Set<number>();
  rand: () => number;
  maxDelay: number;
  /** Timeout for a reply to one's own request. */
  tr: number;
  /** Timeout while waiting on another process's progress. */
  tw: number;
  voteNo: Set<string>;

  constructor(proto: Proto, o: Options) {
    this.proto = proto;
    this.n = o.n ?? 3;
    this.f = o.f ?? 1;
    this.parts = Array.from({ length: this.n }, (_, i) => `P${i + 1}`);
    this.faults = o.faults ?? [];
    this.maxDelay = Math.max(1, o.maxDelay ?? 1);
    this.tr = 2 * this.maxDelay + 1;
    this.tw = 3 * this.tr + 2 * this.maxDelay;
    this.voteNo = new Set((o.voteNo ?? []).map((i) => `P${i}`));
    let t = (o.seed ?? 1) >>> 0;
    this.rand = () => {
      // mulberry32
      t = (t + 0x6d2b79f5) >>> 0;
      let x = t;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  addNode(id: string, host: string, s: any): void {
    this.nodes.set(id, { id, host, timer: null, futile: 0, s });
    this.hosts.set(host, [...(this.hosts.get(host) ?? []), id]);
  }

  hostOf = (id: string): string => this.nodes.get(id)!.host;
  isUp = (id: string): boolean => !this.down.has(this.hostOf(id));

  cut(a: string, b: string): boolean {
    if (!this.side) return false;
    return this.side.has(this.hostOf(a)) !== this.side.has(this.hostOf(b));
  }

  note(line: string): void {
    this.history.push(`${this.round}: ${line}`);
  }

  send(from: string, to: string, kind: string, body: Record<string, unknown> = {}): void {
    if (!this.isUp(from)) return;
    const local = this.hostOf(from) === this.hostOf(to);
    const d = local ? 0 : this.maxDelay === 1 ? 1 : 1 + Math.floor(this.rand() * this.maxDelay);
    this.queue.push({ seq: this.seq++, from, to, kind, body, at: this.round + d });
    if (!local) this.messages++;
    const c = (this.sendCount.get(from) ?? 0) + 1;
    this.sendCount.set(from, c);
    const labels = this.sendLabels.get(from) ?? [];
    labels.push(`${kind} ${to}`);
    this.sendLabels.set(from, labels);
    this.checkFaults(from);
  }

  checkFaults(node: string): void {
    const c = this.sendCount.get(node) ?? 0;
    this.faults.forEach((fault, i) => {
      if (this.firedFaults.has(i) || fault.node !== node || fault.after !== c) return;
      this.firedFaults.add(i);
      if (fault.crash) {
        for (const h of fault.crash) this.down.add(h);
        this.note(`${fault.crash.join(", ")} crash${fault.crash.length === 1 ? "es" : ""}.`);
      }
      if (fault.side) {
        this.side = new Set(fault.side);
        const other = [...this.hosts.keys()].filter((h) => !this.side!.has(h));
        this.note(`The network splits {${fault.side.join(", ")}} from {${other.join(", ")}}.`);
      }
    });
  }

  setTimer(id: string, t: number): void {
    this.nodes.get(id)!.timer = this.round + t;
  }
  clearTimer(id: string): void {
    this.nodes.get(id)!.timer = null;
  }

  force(): void {
    this.forced++;
  }

  run(handlers: Handlers, maxRounds = 400): void {
    for (const n of this.nodes.keys()) this.checkFaults(n); // faults with after = 0
    handlers.start(this);
    while (this.round < maxRounds) {
      // Deliver everything due this round, including local messages sent while delivering.
      for (;;) {
        const due = this.queue.filter((m) => m.at <= this.round).sort((a, b) => a.seq - b.seq);
        if (!due.length) break;
        const m = due[0];
        this.queue = this.queue.filter((x) => x !== m);
        if (!this.isUp(m.to)) continue;
        if (this.cut(m.from, m.to)) continue;
        handlers.deliver(this, m);
      }
      for (const node of this.nodes.values()) {
        if (node.timer !== null && node.timer <= this.round) {
          node.timer = null;
          if (this.isUp(node.id)) handlers.timeout(this, node.id);
        }
      }
      const pending = this.queue.length > 0 || [...this.nodes.values()].some((x) => x.timer !== null && this.isUp(x.id));
      if (!pending) break;
      this.round++;
    }
  }
}

interface Handlers {
  start(sim: Sim): void;
  deliver(sim: Sim, m: Msg): void;
  timeout(sim: Sim, id: string): void;
}

const st = (sim: Sim, id: string) => sim.nodes.get(id)!.s;

/** A timeout that achieved nothing; after a few, the node stops retrying. */
function futile(sim: Sim, id: string): boolean {
  const node = sim.nodes.get(id)!;
  node.futile++;
  return node.futile <= MAX_FUTILE;
}

// ---------------------------------------------------------------------------
// Two-phase commit with cooperative termination (BHG 7.4). ACKs are omitted:
// they only let the coordinator forget the transaction.

function twoPC(): Handlers {
  return {
    start(sim) {
      const c = st(sim, "C");
      c.state = "waiting";
      for (const p of sim.parts) sim.send("C", p, "PREPARE");
      sim.setTimer("C", sim.tr);
      for (const p of sim.parts) sim.setTimer(p, sim.tw);
    },
    deliver(sim, m) {
      if (m.to === "C") {
        const c = st(sim, "C");
        if (m.kind === "YES" && c.state === "waiting") {
          c.votes.add(m.from);
          if (c.votes.size === sim.n) {
            sim.force();
            c.state = "commit";
            sim.note("C has every YES and forces a commit record.");
            sim.clearTimer("C");
            for (const p of sim.parts) sim.send("C", p, "COMMIT");
          }
        } else if (m.kind === "NO" && c.state === "waiting") {
          c.state = "abort";
          sim.note(`${m.from} votes no; C aborts.`);
          sim.clearTimer("C");
          for (const p of sim.parts) if (p !== m.from) sim.send("C", p, "ABORT");
        } else if (m.kind === "ASK" && (c.state === "commit" || c.state === "abort")) {
          sim.send("C", m.from, c.state === "commit" ? "COMMIT" : "ABORT");
        }
        return;
      }
      const p = st(sim, m.to);
      const id = m.to;
      switch (m.kind) {
        case "PREPARE":
          if (p.state !== "working") {
            if (p.state === "abort") sim.send(id, "C", "NO");
            return;
          }
          if (sim.voteNo.has(id)) {
            p.state = "abort";
            sim.clearTimer(id);
            sim.note(`${id} votes no and aborts.`);
            sim.send(id, "C", "NO");
          } else {
            sim.force();
            p.state = "uncertain";
            sim.send(id, "C", "YES");
            sim.setTimer(id, sim.tw);
          }
          return;
        case "COMMIT":
        case "ABORT":
          if (p.state === "working" || p.state === "uncertain") {
            p.state = m.kind === "COMMIT" ? "commit" : "abort";
            if (p.state === "commit") sim.force();
            sim.clearTimer(id);
            sim.note(`${id} learns ${p.state} from ${m.from}.`);
          }
          return;
        case "ASK":
          if (p.state === "working") {
            p.state = "abort";
            sim.clearTimer(id);
            sim.note(`${id} has not voted, so it aborts and answers ${m.from}.`);
          }
          if (p.state === "commit" || p.state === "abort") sim.send(id, m.from, p.state === "commit" ? "COMMIT" : "ABORT");
          return;
      }
    },
    timeout(sim, id) {
      if (id === "C") {
        const c = st(sim, "C");
        if (c.state === "waiting") {
          c.state = "abort";
          sim.note("C times out waiting for votes and aborts.");
          for (const p of sim.parts) sim.send("C", p, "ABORT");
        }
        return;
      }
      const p = st(sim, id);
      if (p.state === "working") {
        p.state = "abort";
        sim.note(`${id} never received PREPARE and aborts on its own.`);
      } else if (p.state === "uncertain") {
        if (!futile(sim, id)) {
          sim.note(`${id} stops asking: everyone it can reach is uncertain.`);
          return;
        }
        sim.note(`${id} times out while uncertain and asks C and the other participants.`);
        for (const q of ["C", ...sim.parts]) if (q !== id) sim.send(id, q, "ASK");
        sim.setTimer(id, sim.tw);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Three-phase commit (BHG 7.5). Participant states: working, uncertain,
// committable (received PRE-COMMIT), commit, abort. On a timeout while
// uncertain or committable a participant suspects whoever it was waiting
// for and elects the smallest-numbered participant it doesn't suspect. The
// new coordinator collects states and applies TR1-TR4.

function threePC(): Handlers {
  const termState = (s: any) => s.state;
  const startTermination = (sim: Sim, id: string) => {
    const p = st(sim, id);
    p.term = { replies: new Map<string, string>([[id, termState(p)]]), phase: "collect" };
    sim.note(`${id} is elected and asks the others for their states.`);
    for (const q of sim.parts) if (q !== id && !p.suspect.has(q)) sim.send(id, q, "STATE?");
    sim.setTimer(id, sim.tr);
  };
  const leaderOf = (sim: Sim, id: string): string => sim.parts.find((q) => !st(sim, id).suspect.has(q))!;
  const decide = (sim: Sim, id: string, d: Decision, why: string) => {
    const p = st(sim, id);
    if (p.state === "commit" || p.state === "abort") return;
    p.state = d;
    if (d === "commit") sim.force();
    sim.clearTimer(id);
    sim.note(`${id} decides ${d} (${why}).`);
  };
  const applyRules = (sim: Sim, id: string) => {
    const p = st(sim, id);
    const states = [...p.term.replies.values()] as string[];
    let d: Decision | null = null;
    let rule = "";
    if (states.includes("abort")) [d, rule] = ["abort", "TR1: someone aborted"];
    else if (states.includes("commit")) [d, rule] = ["commit", "TR2: someone committed"];
    else if (!states.includes("committable")) [d, rule] = ["abort", "TR3: everyone it reached is uncertain"];
    if (d) {
      decide(sim, id, d, rule);
      for (const q of sim.parts) if (q !== id) sim.send(id, q, d === "commit" ? "COMMIT" : "ABORT");
      p.term = null;
      return;
    }
    // TR4: someone is committable and no one committed.
    p.state = "committable";
    p.term.phase = "precommit";
    p.term.acks = new Set<string>();
    p.term.waiting = new Set([...p.term.replies.entries()].filter(([q, s]) => q !== id && s === "uncertain").map(([q]) => q));
    sim.note(`${id} applies TR4: some process is committable, so it sends PRE-COMMIT to the uncertain ones.`);
    if (p.term.waiting.size === 0) return finishTR4(sim, id);
    for (const q of p.term.waiting) sim.send(id, q, "PRE-COMMIT");
    sim.setTimer(id, sim.tr);
  };
  const finishTR4 = (sim: Sim, id: string) => {
    decide(sim, id, "commit", "TR4");
    for (const q of sim.parts) if (q !== id) sim.send(id, q, "COMMIT");
    st(sim, id).term = null;
  };
  return {
    start(sim) {
      st(sim, "C").state = "waiting";
      for (const p of sim.parts) sim.send("C", p, "PREPARE");
      sim.setTimer("C", sim.tr);
      for (const p of sim.parts) sim.setTimer(p, sim.tw);
    },
    deliver(sim, m) {
      if (m.to === "C") {
        const c = st(sim, "C");
        if (m.kind === "YES" && c.state === "waiting") {
          c.votes.add(m.from);
          if (c.votes.size === sim.n) {
            c.state = "precommit";
            sim.note("C has every YES and sends PRE-COMMIT.");
            for (const p of sim.parts) sim.send("C", p, "PRE-COMMIT");
            sim.setTimer("C", sim.tr);
          }
        } else if (m.kind === "NO" && c.state === "waiting") {
          c.state = "abort";
          sim.clearTimer("C");
          sim.note(`${m.from} votes no; C aborts.`);
          for (const p of sim.parts) if (p !== m.from) sim.send("C", p, "ABORT");
        } else if (m.kind === "ACK" && c.state === "precommit") {
          c.acks.add(m.from);
          if (c.acks.size === sim.n) {
            c.state = "commit";
            sim.force();
            sim.clearTimer("C");
            sim.note("C has every ACK, forces a commit record and sends COMMIT.");
            for (const p of sim.parts) sim.send("C", p, "COMMIT");
          }
        }
        return;
      }
      const id = m.to;
      const p = st(sim, id);
      if (p.term && m.kind === "STATE") {
        if (p.term.phase === "collect") {
          p.term.replies.set(m.from, m.body.state as string);
          if (p.term.replies.size === sim.parts.filter((q) => !p.suspect.has(q)).length) {
            sim.clearTimer(id);
            applyRules(sim, id);
          }
        }
        return;
      }
      if (p.term && m.kind === "ACK" && p.term.phase === "precommit") {
        p.term.acks.add(m.from);
        if ([...p.term.waiting].every((q: string) => p.term.acks.has(q))) {
          sim.clearTimer(id);
          finishTR4(sim, id);
        }
        return;
      }
      const decided = p.state === "commit" || p.state === "abort";
      switch (m.kind) {
        case "PREPARE":
          if (p.state !== "working") {
            if (p.state === "abort") sim.send(id, "C", "NO");
            return;
          }
          if (sim.voteNo.has(id)) {
            p.state = "abort";
            sim.clearTimer(id);
            sim.note(`${id} votes no and aborts.`);
            sim.send(id, "C", "NO");
          } else {
            sim.force();
            p.state = "uncertain";
            p.waitingOn = "C";
            sim.send(id, "C", "YES");
            sim.setTimer(id, sim.tw);
          }
          return;
        case "PRE-COMMIT":
          if (decided) return;
          p.state = "committable";
          p.waitingOn = m.from;
          sim.send(id, m.from, "ACK");
          sim.setTimer(id, sim.tw);
          return;
        case "COMMIT":
        case "ABORT": {
          const wasTerm = p.term !== null && !decided;
          decide(sim, id, m.kind === "COMMIT" ? "commit" : "abort", `told by ${m.from}`);
          p.term = null;
          // A termination coordinator that learns the outcome passes it on.
          if (wasTerm) for (const q of sim.parts) if (q !== id && q !== m.from) sim.send(id, q, m.kind);
          return;
        }
        case "STATE":
          if (decided) sim.send(id, m.from, p.state === "commit" ? "COMMIT" : "ABORT");
          return;
        case "ELECT":
          // Elected by another participant: answer with the decision, or run termination.
          if (p.state === "working") decide(sim, id, "abort", "it had not voted");
          if (p.state === "commit" || p.state === "abort") sim.send(id, m.from, p.state === "commit" ? "COMMIT" : "ABORT");
          else if (!p.term) {
            p.suspect.add("C");
            startTermination(sim, id);
          }
          return;
        case "STATE?":
          if (p.state === "working") decide(sim, id, "abort", "it had not voted");
          // Follow the new coordinator: our wait is now on it.
          if (!decided && p.state !== "abort") {
            p.waitingOn = m.from;
            p.term = null;
            sim.setTimer(id, sim.tw);
          }
          sim.send(id, m.from, "STATE", { state: termState(p) });
          return;
      }
    },
    timeout(sim, id) {
      if (id === "C") {
        const c = st(sim, "C");
        if (c.state === "waiting") {
          c.state = "abort";
          sim.note("C times out waiting for votes and aborts.");
          for (const p of sim.parts) sim.send("C", p, "ABORT");
        } else if (c.state === "precommit") {
          c.state = "commit";
          sim.force();
          sim.note("C times out waiting for ACKs, treats the silent participants as crashed, and commits.");
          for (const p of sim.parts) sim.send("C", p, "COMMIT");
        }
        return;
      }
      const p = st(sim, id);
      if (p.state === "working") {
        decide(sim, id, "abort", "no PREPARE arrived");
        return;
      }
      if (p.state === "commit" || p.state === "abort") return;
      if (p.term) {
        // Our own collection or PRE-COMMIT round timed out: the silent ones crashed.
        if (p.term.phase === "collect") {
          for (const q of sim.parts) if (!p.term.replies.has(q)) p.suspect.add(q);
          applyRules(sim, id);
        } else {
          finishTR4(sim, id);
        }
        return;
      }
      if (!futile(sim, id)) return;
      p.suspect.add(p.waitingOn);
      p.suspect.add("C");
      const leader = leaderOf(sim, id);
      if (leader === id) startTermination(sim, id);
      else {
        p.waitingOn = leader;
        sim.note(`${id} times out and asks ${leader} to run the termination protocol.`);
        sim.send(id, leader, "ELECT");
        sim.setTimer(id, sim.tw);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Paxos Commit (Gray and Lamport 2006, section 4). One Paxos instance per
// participant (RM) decides Prepared or Aborted. The initial leader shares
// host C with acceptor A1; a backup leader L2 shares host A2 with acceptor
// A2. Ballot 0 belongs to the RM itself, odd ballots to C, even ballots
// above 0 to L2. As in Gray and Lamport's cost model, each RM sends its
// ballot 0 phase 2a message to F + 1 acceptors (A1, A2); the others take part
// only in later ballots. Acceptors send phase 2b to the ballot's leader.

const PREPARED = "Prepared";
const ABORTED = "Aborted";

function paxosCommit(): Handlers {
  const acceptors = (sim: Sim) => Array.from({ length: 2 * sim.f + 1 }, (_, i) => `A${i + 1}`);
  const owner = (b: number) => (b === 0 || b % 2 === 1 ? "C" : "L2");
  const leaderDecide = (sim: Sim, id: string) => {
    const l = st(sim, id);
    if (l.decision) return;
    const vals = sim.parts.map((p) => l.chosen.get(p));
    let d: Decision | null = null;
    if (vals.includes(ABORTED)) d = "abort";
    else if (vals.every((v) => v === PREPARED)) d = "commit";
    if (!d) return;
    l.decision = d;
    sim.clearTimer(id);
    sim.note(`${id} learns that every instance is decided: ${d}.`);
    for (const p of sim.parts) sim.send(id, p, d === "commit" ? "COMMIT" : "ABORT");
  };
  const startBallot = (sim: Sim, id: string) => {
    const l = st(sim, id);
    l.ballot = l.ballot === 0 ? (id === "C" ? 1 : 2) : l.ballot + 2;
    l.p1 = new Map<string, Map<string, unknown>>();
    l.p2 = new Map<string, Set<string>>();
    const todo = sim.parts.filter((p) => !l.chosen.has(p));
    sim.note(`${id} starts ballot ${l.ballot} for ${todo.join(", ")}.`);
    for (const a of acceptors(sim)) sim.send(id, a, "1a", { b: l.ballot, inst: todo });
    sim.setTimer(id, sim.tr);
  };
  return {
    start(sim) {
      for (const p of sim.parts) sim.send("C", p, "PREPARE");
      for (const p of sim.parts) sim.setTimer(p, sim.tw);
      sim.setTimer("C", sim.tw);
    },
    deliver(sim, m) {
      const id = m.to;
      const s = st(sim, id);
      if (id.startsWith("A")) {
        // Acceptor.
        if (m.kind === "2a") {
          const { inst, b, v } = m.body as { inst: string; b: number; v: string };
          if (b >= (s.maxBal.get(inst) ?? 0)) {
            s.maxBal.set(inst, b);
            s.acc.set(inst, { b, v });
            sim.force();
            sim.send(id, owner(b), "2b", { inst, b, v, a: id });
          }
        } else if (m.kind === "1a") {
          const { b, inst } = m.body as { b: number; inst: string[] };
          const report: Record<string, unknown> = {};
          for (const i of inst) {
            if (b > (s.maxBal.get(i) ?? 0)) s.maxBal.set(i, b);
            report[i] = s.acc.get(i) ?? null;
          }
          if (inst.every((i) => s.maxBal.get(i) === b)) sim.send(id, m.from, "1b", { b, a: id, report });
        }
        return;
      }
      if (id === "C" || id === "L2") {
        if (m.kind === "2b") {
          const { inst, b, v, a } = m.body as { inst: string; b: number; v: string; a: string };
          const key = `${inst}@${b}`;
          const set: Set<string> = s.votes.get(key) ?? new Set();
          set.add(a);
          s.votes.set(key, set);
          if (set.size >= sim.f + 1 && !s.chosen.has(inst)) {
            s.chosen.set(inst, v);
            leaderDecide(sim, id);
          }
        } else if (m.kind === "1b") {
          const { b, a, report } = m.body as { b: number; a: string; report: Record<string, { b: number; v: string } | null> };
          if (b !== s.ballot || s.phase2Sent?.has(b)) return;
          s.p1.set(a, report);
          if (s.p1.size >= sim.f + 1) {
            s.phase2Sent = new Set([...(s.phase2Sent ?? []), b]);
            for (const inst of Object.keys(report)) {
              let best: { b: number; v: string } | null = null;
              for (const r of s.p1.values()) {
                const x = (r as Record<string, { b: number; v: string } | null>)[inst];
                if (x && (!best || x.b > best.b)) best = x;
              }
              const v = best ? best.v : ABORTED;
              for (const acc of acceptors(sim)) sim.send(id, acc, "2a", { inst, b, v });
            }
          }
        } else if (m.kind === "HELP") {
          if (s.decision) sim.send(id, m.from, s.decision === "commit" ? "COMMIT" : "ABORT");
          else if (sim.nodes.get(id)!.timer === null || id === "L2" && s.ballot === 0) {
            sim.note(`${id} is asked by ${m.from} and takes over as leader.`);
            startBallot(sim, id);
          }
        }
        return;
      }
      // RM.
      switch (m.kind) {
        case "PREPARE": {
          if (s.state !== "working") return;
          const v = sim.voteNo.has(id) ? ABORTED : PREPARED;
          if (v === PREPARED) {
            sim.force();
            s.state = "prepared";
          } else {
            s.state = "abort";
            sim.note(`${id} votes Aborted and aborts.`);
          }
          for (const a of acceptors(sim).slice(0, sim.f + 1)) sim.send(id, a, "2a", { inst: id, b: 0, v });
          if (v === PREPARED) sim.setTimer(id, sim.tw);
          else sim.clearTimer(id);
          return;
        }
        case "COMMIT":
        case "ABORT":
          if (s.state === "working" || s.state === "prepared") {
            s.state = m.kind === "COMMIT" ? "commit" : "abort";
            if (s.state === "commit") sim.force();
            sim.clearTimer(id);
            sim.note(`${id} learns ${s.state} from ${m.from}.`);
          }
          return;
      }
    },
    timeout(sim, id) {
      const s = st(sim, id);
      if (id === "C" || id === "L2") {
        if (s.decision) return;
        if (!futile(sim, id)) {
          sim.note(`${id} cannot reach a majority of acceptors and stops trying.`);
          return;
        }
        startBallot(sim, id);
        return;
      }
      if (s.state === "working") {
        s.state = "abort";
        sim.note(`${id} never received PREPARE, aborts and votes Aborted.`);
        for (const a of acceptors(sim).slice(0, sim.f + 1)) sim.send(id, a, "2a", { inst: id, b: 0, v: ABORTED });
      } else if (s.state === "prepared") {
        if (!futile(sim, id)) {
          sim.note(`${id} stops asking: no leader it can reach can decide.`);
          return;
        }
        sim.note(`${id} times out and asks the leaders for the outcome.`);
        sim.send(id, "C", "HELP");
        sim.send(id, "L2", "HELP");
        sim.setTimer(id, sim.tw);
      }
    },
  };
}

// ---------------------------------------------------------------------------

export function build(proto: Proto, o: Options = {}): Sim {
  const sim = new Sim(proto, o);
  if (proto === "paxos") {
    sim.addNode("C", "C", { ballot: 0, votes: new Map(), chosen: new Map(), decision: null });
    sim.addNode("A1", "C", { maxBal: new Map(), acc: new Map() });
    for (const p of sim.parts) sim.addNode(p, p, { state: "working" });
    sim.addNode("A2", "A2", { maxBal: new Map(), acc: new Map() });
    sim.addNode("L2", "A2", { ballot: 0, votes: new Map(), chosen: new Map(), decision: null });
    for (let i = 3; i <= 2 * sim.f + 1; i++) sim.addNode(`A${i}`, `A${i}`, { maxBal: new Map(), acc: new Map() });
  } else {
    sim.addNode("C", "C", { state: "idle", votes: new Set(), acks: new Set() });
    for (const p of sim.parts) sim.addNode(p, p, { state: "working", suspect: new Set(), term: null, waitingOn: "C" });
  }
  return sim;
}

const HANDLERS: Record<Proto, () => Handlers> = { "2pc": twoPC, "3pc": threePC, paxos: paxosCommit };

function decisionOf(proto: Proto, id: string, s: any): Decision | null {
  if (proto === "paxos" && (id === "C" || id === "L2")) return s.decision ?? null;
  if (s.state === "commit") return "commit";
  if (s.state === "abort") return "abort";
  return null;
}

export function simulate(proto: Proto, o: Options = {}): Result {
  const sim = build(proto, o);
  sim.run(HANDLERS[proto](), o.maxRounds ?? 400);
  const decisions: Record<string, Decision> = {};
  for (const node of sim.nodes.values()) {
    if (node.id.startsWith("A")) continue;
    const d = decisionOf(proto, node.id, node.s);
    if (d) decisions[node.id] = d;
  }
  const parts: PartView[] = sim.parts.map((id) => {
    const s = st(sim, id);
    return { id, up: sim.isUp(id), state: s.state, decision: decisionOf(proto, id, s) };
  });
  const blocked = parts.filter((p) => p.up && !p.decision).map((p) => p.id);
  const ds = new Set(Object.values(decisions));
  const verdict: Verdict = ds.size > 1 ? "violation" : blocked.length ? "blocked" : ds.has("commit") ? "commit" : "abort";
  const sends: Record<string, string[]> = {};
  for (const [k, v] of sim.sendLabels) sends[k] = v;
  return { proto, parts, decisions, verdict, blocked, messages: sim.messages, forced: sim.forced, rounds: sim.round, sends, history: sim.history };
}

// ---------------------------------------------------------------------------
// What the figure shows: for each protocol, one run per failure point along
// the coordinator's sends in the failure-free run.

export type FailureKind = "crash" | "partition";
export const PARTITION_SIDE = ["C", "P1"];

export function failurePoints(proto: Proto, n = 3): string[] {
  return simulate(proto, { n }).sends["C"] ?? [];
}

export function faultFor(kind: FailureKind, after: number): Fault {
  return kind === "crash" ? { node: "C", after, crash: ["C"] } : { node: "C", after, side: PARTITION_SIDE };
}

export interface Cell {
  after: number;
  /** The coordinator's message just before the failure, or null for k = 0. */
  label: string | null;
  result: Result;
}

export function strip(proto: Proto, kind: FailureKind, n = 3): Cell[] {
  const labels = failurePoints(proto, n);
  const cells: Cell[] = [];
  for (let k = 0; k <= labels.length; k++) {
    cells.push({ after: k, label: k ? labels[k - 1] : null, result: simulate(proto, { n, faults: [faultFor(kind, k)] }) });
  }
  return cells;
}

/**
 * The cell each row opens on: right after the last PREPARE (where 2PC
 * blocks after a crash), or for 3PC and for 2PC under a partition, right
 * after the first message of the second round.
 */
export function preferredCell(proto: Proto, kind: FailureKind, n = 3): number {
  if (proto === "paxos") return n;
  if (proto === "2pc" && kind === "crash") return n;
  return n + 1;
}
