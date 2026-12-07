// Discrete-event simulation of primary-backup replication with a view service,
// in the style of the MIT 6.824 primary/backup lab, with optional leases and
// optional asynchronous replication. Free of the DOM: render.ts, client.ts and
// the tests run it.
//
// Nodes: the view service "vs", servers "s1" (primary of view 1) and "s2"
// (its backup), and clients "a" and "b". Every message takes DELAY ms. A
// failure at time `at` either crashes s1 or partitions {s1, a} from
// {vs, s2, b}; a message is delivered only if its link is still up when it
// arrives, so messages in flight across the failure are lost.

export type Failure = "crash" | "partition";
export type NodeId = "vs" | "s1" | "s2" | "a" | "b";
export type ServerId = "s1" | "s2";
export type ClientId = "a" | "b";

export interface Setting {
  failure: Failure;
  /** Time of the failure, ms. */
  at: number;
  /** The primary serves only while it holds a lease, and the view service waits for it to expire. */
  lease: boolean;
  /** The primary replies only after the backup has applied the write. */
  sync: boolean;
}

export const PARAMS = {
  delay: 10, // one-way message delay, ms
  ping: 100, // each server pings the view service this often
  deadPings: 5, // declared dead after this many ping intervals without a ping
  lease: 500, // lease term, ms, counted from the ping that obtained it
  lag: 40, // asynchronous replication: the backup receives a write this long after the primary applies it (delay included)
  timeout: 100, // client RPC timeout
  think: 30, // client pause between operations
  horizon: 1600, // simulated time, ms
} as const;

export const AT_MIN = 100;
export const AT_MAX = 800;

export interface View {
  num: number;
  primary: ServerId;
  backup: ServerId | null;
}

export interface Op {
  client: ClientId;
  id: number;
  kind: "w" | "r";
  /** Value written, or value returned by a read ("" = the initial value). */
  value: string;
  invoke: number;
  /** Time of the reply or of the timeout. */
  end: number;
  ok: boolean;
  /** Which server answered (ok replies and explicit rejections). */
  server: ServerId | null;
}

export interface Span {
  from: number;
  to: number;
}

export interface Outcome {
  setting: Setting;
  ops: Op[];
  /** Time the view service switched to view 2, or null. */
  viewChange: number | null;
  /** Time s2 learned that it is primary, or null. */
  s2Primary: number | null;
  /** Lease validity per server (lease mode), merged. */
  leases: Record<ServerId, Span[]>;
  /** Final log (written values in order) at each server. */
  logs: Record<ServerId, string[]>;
  /** Time s1 stopped serving because its lease expired with no renewal, or null. */
  s1LeaseEnd: number | null;
  /** Primary of the view service's final view. */
  finalPrimary: ServerId;
}

type Msg =
  | { k: "ping"; from: ServerId; viewNum: number; sent: number }
  | { k: "pingReply"; view: View; lease: boolean; sent: number }
  | { k: "req"; from: ClientId; op: number; kind: "w" | "r"; value: string }
  | { k: "reply"; op: number; ok: boolean; value: string; server: ServerId }
  | { k: "fwd"; viewNum: number; op: number; value: string; from: ClientId; origin: ServerId }
  | { k: "fwdAck"; op: number; ok: boolean }
  | { k: "ship"; viewNum: number; value: string }
  | { k: "getView"; from: ClientId; attempt: number }
  | { k: "view"; view: View; attempt: number };

interface Ev {
  t: number;
  seq: number;
  run: () => void;
}

const SIDE_A = new Set<NodeId>(["s1", "a"]);

/** Whether a message from `from` to `to` arriving at time t is delivered. */
export function linkUp(s: Setting, from: NodeId, to: NodeId, t: number): boolean {
  if (t < s.at) return true;
  if (s.failure === "crash") return from !== "s1" && to !== "s1";
  return SIDE_A.has(from) === SIDE_A.has(to);
}

export function simulate(s: Setting): Outcome {
  const P = PARAMS;
  const events: Ev[] = [];
  let seq = 0;
  const at = (t: number, run: () => void) => {
    events.push({ t, seq: seq++, run });
  };
  const send = (from: NodeId, to: NodeId, t: number, msg: Msg, extra = 0) => {
    const arrive = t + extra + P.delay;
    if (!linkUp(s, from, to, arrive)) return;
    at(arrive, () => deliver(to, msg, arrive));
  };

  // View service.
  let view: View = { num: 1, primary: "s1", backup: "s2" };
  let acked = true;
  const lastPing: Record<ServerId, number> = { s1: 0, s2: 0 };
  let leaseExpVS = 0;
  let viewChange: number | null = null;

  // Servers.
  const sv = {
    s1: { view: { ...view } as View, value: "", log: [] as string[], leaseExp: -1, pending: new Map<number, { from: ClientId; value: string }>() },
    s2: { view: { ...view } as View, value: "", log: [] as string[], leaseExp: -1, pending: new Map<number, { from: ClientId; value: string }>() },
  };
  const leases: Record<ServerId, Span[]> = { s1: [], s2: [] };
  let s2Primary: number | null = null;
  const alive = (id: ServerId, t: number) => !(s.failure === "crash" && id === "s1" && t >= s.at);

  const addLease = (id: ServerId, from: number, to: number) => {
    const list = leases[id];
    const last = list[list.length - 1];
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else list.push({ from, to });
  };

  // Clients.
  const ops: Op[] = [];
  let nextOpId = 1;
  const cl = {
    a: { guess: "s1" as ServerId, count: 0, cur: null as Op | null, attempt: 0 },
    b: { guess: "s1" as ServerId, count: 0, cur: null as Op | null, attempt: 0 },
  };

  const startOp = (c: ClientId, t: number) => {
    if (t >= P.horizon) return;
    const st = cl[c];
    st.count += 1;
    const kind: "w" | "r" = st.count % 2 === 1 ? "w" : "r";
    const op: Op = {
      client: c,
      id: nextOpId++,
      kind,
      value: kind === "w" ? `${c}${(st.count + 1) / 2}` : "",
      invoke: t,
      end: -1,
      ok: false,
      server: null,
    };
    st.cur = op;
    send(c, st.guess, t, { k: "req", from: c, op: op.id, kind, value: op.value });
    const id = op.id;
    at(t + P.timeout, () => {
      if (st.cur && st.cur.id === id) fail(c, t + P.timeout, null);
    });
  };

  const finish = (c: ClientId, t: number) => {
    const st = cl[c];
    if (!st.cur) return;
    st.cur.end = t;
    ops.push(st.cur);
    st.cur = null;
  };

  const fail = (c: ClientId, t: number, server: ServerId | null) => {
    const st = cl[c];
    if (!st.cur) return;
    st.cur.ok = false;
    st.cur.server = server;
    if (st.cur.kind === "r") st.cur.value = "";
    finish(c, t);
    // Ask the view service for the current primary, then go on.
    const attempt = ++st.attempt;
    send(c, "vs", t, { k: "getView", from: c, attempt });
    at(t + P.timeout, () => {
      if (st.attempt === attempt) {
        st.attempt += 1;
        startOp(c, t + P.timeout + P.think);
      }
    });
  };

  const deliver = (to: NodeId, m: Msg, t: number) => {
    if (to === "vs") {
      if (m.k === "ping") {
        lastPing[m.from] = t;
        if (m.from === view.primary && m.viewNum === view.num) acked = true;
        let grant = false;
        if (s.lease && m.from === view.primary) {
          leaseExpVS = t + P.lease;
          grant = true;
        }
        send("vs", m.from, t, { k: "pingReply", view: { ...view }, lease: grant, sent: m.sent });
      } else if (m.k === "getView") {
        send("vs", m.from, t, { k: "view", view: { ...view }, attempt: m.attempt });
      }
      return;
    }
    if (to === "a" || to === "b") {
      const st = cl[to];
      if (m.k === "reply") {
        if (!st.cur || st.cur.id !== m.op) return;
        if (m.ok) {
          st.cur.ok = true;
          st.cur.server = m.server;
          if (st.cur.kind === "r") st.cur.value = m.value;
          finish(to, t);
          startOp(to, t + P.think);
        } else {
          fail(to, t, m.server);
        }
      } else if (m.k === "view") {
        if (m.attempt !== st.attempt) return;
        st.attempt += 1;
        st.guess = m.view.primary;
        startOp(to, t + P.think);
      }
      return;
    }
    // A server.
    const id = to;
    if (!alive(id, t)) return;
    const me = sv[id];
    if (m.k === "pingReply") {
      me.view = { ...m.view };
      if (m.lease && m.view.primary === id) {
        me.leaseExp = m.sent + P.lease;
        addLease(id, t, me.leaseExp);
      }
      if (id === "s2" && m.view.primary === "s2" && s2Primary === null) s2Primary = t;
    } else if (m.k === "req") {
      const isPrimary = me.view.primary === id;
      const leased = !s.lease || t < me.leaseExp;
      if (!isPrimary || !leased) {
        send(id, m.from, t, { k: "reply", op: m.op, ok: false, value: "", server: id });
      } else if (m.kind === "r") {
        send(id, m.from, t, { k: "reply", op: m.op, ok: true, value: me.value, server: id });
      } else if (me.view.backup && s.sync) {
        me.pending.set(m.op, { from: m.from, value: m.value });
        send(id, me.view.backup, t, { k: "fwd", viewNum: me.view.num, op: m.op, value: m.value, from: m.from, origin: id });
      } else {
        me.value = m.value;
        me.log.push(m.value);
        send(id, m.from, t, { k: "reply", op: m.op, ok: true, value: "", server: id });
        // The write reaches the backup P.lag ms after the primary applied it, message delay included.
        if (me.view.backup) send(id, me.view.backup, t, { k: "ship", viewNum: me.view.num, value: m.value }, P.lag - P.delay);
      }
    } else if (m.k === "fwd") {
      const ok = me.view.num === m.viewNum && me.view.backup === id;
      if (ok) {
        me.value = m.value;
        me.log.push(m.value);
      }
      send(id, m.origin, t, { k: "fwdAck", op: m.op, ok });
    } else if (m.k === "fwdAck") {
      const p = me.pending.get(m.op);
      if (!p) return;
      me.pending.delete(m.op);
      if (m.ok) {
        me.value = p.value;
        me.log.push(p.value);
      }
      send(id, p.from, t, { k: "reply", op: m.op, ok: m.ok, value: "", server: id });
    } else if (m.k === "ship") {
      if (me.view.num === m.viewNum && me.view.backup === id) {
        me.value = m.value;
        me.log.push(m.value);
      }
    }
  };

  // Periodic pings, the view service's check, and the clients' first operations.
  for (const [id, offset] of [["s1", 0], ["s2", 50]] as const) {
    for (let t = offset; t < P.horizon; t += P.ping) {
      at(t, () => {
        if (alive(id, t)) send(id, "vs", t, { k: "ping", from: id, viewNum: sv[id].view.num, sent: t });
      });
    }
  }
  at(25, () => startOp("a", 25));
  at(40, () => startOp("b", 40));

  const deadAfter = P.deadPings * P.ping;
  for (let t = 0; t <= P.horizon; t++) {
    // Process every event at time t, including ones scheduled for t while processing.
    for (;;) {
      let best = -1;
      for (let j = 0; j < events.length; j++) {
        const e = events[j];
        if (e.t === t && (best < 0 || e.seq < events[best].seq)) best = j;
      }
      if (best < 0) break;
      const [e] = events.splice(best, 1);
      e.run();
    }
    // The view service changes the view once the primary is dead, the view is
    // acknowledged and, with leases, the primary's lease has expired.
    if (view.num === 1 && acked && view.backup && t - lastPing[view.primary] > deadAfter && (!s.lease || t >= leaseExpVS)) {
      view = { num: 2, primary: view.backup, backup: null };
      acked = false;
      viewChange = t;
    }
  }

  // Operations still waiting for an answer at the end are recorded without one.
  for (const c of ["a", "b"] as const) {
    const cur = cl[c].cur;
    if (cur) {
      cur.end = P.horizon;
      if (cur.kind === "r") cur.value = "";
      ops.push(cur);
    }
  }

  // s1's lease end: the end of its last lease span if it was cut off.
  let s1LeaseEnd: number | null = null;
  if (s.lease) {
    const last = leases.s1[leases.s1.length - 1];
    if (last && last.to < P.horizon) s1LeaseEnd = last.to;
  }
  if (s.failure === "crash") {
    for (const span of leases.s1) span.to = Math.min(span.to, s.at);
  }
  ops.sort((x, y) => x.invoke - y.invoke || x.id - y.id);
  return {
    setting: s,
    ops,
    viewChange,
    s2Primary,
    leases,
    logs: { s1: sv.s1.log, s2: sv.s2.log },
    s1LeaseEnd,
    finalPrimary: view.primary,
  };
}

/** Acknowledged writes that are missing from the final primary's log. */
export function lostWrites(o: Outcome): Op[] {
  const log = new Set(o.logs[o.finalPrimary]);
  return o.ops.filter((op) => op.kind === "w" && op.ok && !log.has(op.value));
}

/**
 * Reads that return a value older than the latest write acknowledged before
 * the read began. With one primary at a time the order of acknowledgements is
 * the order in which the primary applied the writes, so a read is stale when
 * some acknowledged write W2 ended before the read was invoked and was
 * acknowledged after the write W whose value the read returns (or W is the
 * initial value). A write with no acknowledgement may take effect at any later
 * time, so a read of its value is never stale. Two overlapping writes can be
 * linearized in either order, so a stale read in this sense is not always a
 * linearizability violation; it is one whenever W2 also started after W ended.
 */
export function staleReads(o: Outcome): Op[] {
  const acked = o.ops.filter((op) => op.kind === "w" && op.ok);
  const byValue = new Map(o.ops.filter((op) => op.kind === "w").map((w) => [w.value, w]));
  return o.ops.filter((r) => {
    if (r.kind !== "r" || !r.ok) return false;
    const w = r.value === "" ? null : byValue.get(r.value)!;
    if (w !== null && !w.ok) return false;
    const wEnd = w === null ? -Infinity : w.end;
    return acked.some((w2) => w2 !== w && w2.end < r.invoke && w2.end > wEnd);
  });
}

/** Total time in which both servers held valid leases. */
export function leaseOverlap(o: Outcome): number {
  let total = 0;
  for (const x of o.leases.s1)
    for (const y of o.leases.s2) total += Math.max(0, Math.min(x.to, y.to) - Math.max(x.from, y.from));
  return total;
}

/** A client's gap: from the failure to its first successful operation that started after it. */
export function gap(o: Outcome, c: ClientId): number | null {
  const after = o.ops.find((op) => op.client === c && op.ok && op.invoke >= o.setting.at);
  return after ? after.end - o.setting.at : null;
}

export interface Preset {
  setting: Setting;
  /** The control rows this copy of the figure shows. */
  rows: ("sync" | "lease")[];
}

export const PRESETS: Record<string, Preset> = {
  crash: { setting: { failure: "crash", at: 370, lease: false, sync: true }, rows: ["sync"] },
  partition: { setting: { failure: "partition", at: 370, lease: false, sync: true }, rows: ["lease", "sync"] },
};

export const presetKey = (v: unknown): string => (typeof v === "string" && v in PRESETS ? v : "crash");
