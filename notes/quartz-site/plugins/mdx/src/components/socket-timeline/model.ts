// Replay model for the socket timeline, free of the DOM. The input is real:
// syscalls and loopback TCP segments recorded on Linux 6.18
// (content/systems/networks/sockets-experiments/figure.json). From them this
// file derives every socket's TCP state over time (RFC 9293 §3.3.2), the
// listener's accept-queue length, which SYNs the listener answered, and the
// list of events the figure steps through. Nothing here is simulated: a state
// changes only when a recorded segment or syscall changes it.

import recorded from "../../../../../../content/systems/networks/sockets-experiments/figure.json";

/** [who, call, entered, returned (null: still blocked at the cut), return value or peer port] */
export type Call = [string, string, number, number | null, number | null];
/** [time, source port, destination port, flags, seq, ack, payload bytes] */
export type Pkt = [number, number, number, string, number, number, number];

export interface Scenario {
  port: number;
  /** sk_max_ack_backlog: the listen() backlog after the somaxconn cap */
  limit: number;
  /** end of the recorded window, µs */
  end: number;
  calls: Call[];
  packets: Pkt[];
  counters?: Record<string, number>;
}

export const SCENARIOS = recorded as unknown as Record<string, Scenario>;
export const BACKLOGS = [1, 2, 4, 8];

export interface Interval {
  state: string;
  t0: number;
  t1: number;
  /** ESTABLISHED on the server side, handshake done, not yet accepted */
  queued: boolean;
}

export interface Syn {
  t: number;
  port: number;
  answered: boolean;
  /** accept-queue length when the SYN arrived */
  queue: number;
  /** 1 for the first SYN of a connection, 2 for its first retransmission, ... */
  attempt: number;
}

export interface Change {
  sock: string;
  from: string | null;
  to: string | null;
  queued: boolean;
}

export interface Event {
  t: number;
  kind: "pkt" | "enter" | "return" | "call";
  /** index into calls or packets */
  index: number;
  /** state changes this event caused */
  changes: Change[];
  /** accept-queue length after the event */
  queue: number;
  /** for an accept() return: the connection it took (client port) */
  took?: number;
  syn?: Syn;
}

export interface Replay {
  sc: Scenario;
  sockets: Map<string, Interval[]>;
  /** [time, length] at every change, starting at listen() */
  queue: [number, number][];
  syns: Syn[];
  events: Event[];
  /** client ports in the order they first appear */
  clients: number[];
}

export const sockKey = (local: number, remote: number): string => `${local}-${remote}`;

/** Does ack acknowledge the sequence number seq, modulo 2^32? */
export function acks(ack: number, seq: number): boolean {
  return (((ack - seq - 1) % 2 ** 32) + 2 ** 32) % 2 ** 32 < 2 ** 31;
}

const CLOSING_ON_SEND: Record<string, string> = { ESTABLISHED: "FIN_WAIT1", CLOSE_WAIT: "LAST_ACK" };

export function replay(sc: Scenario): Replay {
  const sockets = new Map<string, Interval[]>();
  const cur = new Map<string, string | null>();
  const finSeq = new Map<string, number>();
  const queue: [number, number][] = [];
  const syns: Syn[] = [];
  const attempts = new Map<number, number>();
  const accepted: number[] = [];
  const fifo: number[] = [];
  const clients: number[] = [];
  let changes: Change[] = [];

  const set = (sock: string, to: string | null, t: number, queued = false): void => {
    const list = sockets.get(sock) ?? [];
    const last = list[list.length - 1];
    const from = cur.get(sock) ?? null;
    if (last && last.t1 === Infinity) last.t1 = t;
    if (to !== null) list.push({ state: to, t0: t, t1: Infinity, queued });
    sockets.set(sock, list);
    cur.set(sock, to);
    changes.push({ sock, from, to, queued });
  };

  type Item = { t: number; order: number; i: number; kind: "pkt" | "listen" | "accept" };
  const items: Item[] = sc.packets.map((p, i) => ({ t: p[0], order: 0, i, kind: "pkt" as const }));
  sc.calls.forEach((c, i) => {
    if (c[1] === "listen") items.push({ t: c[3] ?? c[2], order: 1, i, kind: "listen" });
    if (c[1] === "accept" && c[3] !== null) items.push({ t: c[3], order: 1, i, kind: "accept" });
    if (c[1] === "connect" && !clients.includes(Number(c[0]))) clients.push(Number(c[0]));
  });
  items.sort((a, b) => a.t - b.t || a.order - b.order || a.i - b.i);

  const effects = new Map<string, { changes: Change[]; queue: number; took?: number; syn?: Syn }>();
  const lsock = sockKey(sc.port, 0);
  for (const it of items) {
    changes = [];
    let took: number | undefined;
    let syn: Syn | undefined;
    if (it.kind === "listen") {
      set(lsock, "LISTEN", it.t);
      queue.push([it.t, 0]);
    } else if (it.kind === "accept") {
      // accept() takes the connection at the head of the queue
      took = fifo.shift();
      if (took === undefined) throw new Error("accept() returned with an empty queue");
      accepted.push(took);
      set(sockKey(sc.port, took), "ESTABLISHED", it.t, false);
      queue.push([it.t, fifo.length]);
    } else {
      const [t, sp, dp, flags, seq, ack, len] = sc.packets[it.i];
      const toServer = dp === sc.port;
      const client = toServer ? sp : dp;
      if (!clients.includes(client)) clients.push(client);
      const cs = sockKey(client, sc.port);
      const ss = sockKey(sc.port, client);
      const [me, peer] = toServer ? [cs, ss] : [ss, cs];
      if (flags === "S") {
        // Answered if a SYN-ACK reaches this port before its next SYN.
        let answered = false;
        for (const q of sc.packets.slice(it.i + 1)) {
          if (q[1] === client && q[3] === "S") break;
          if (q[2] === client && q[3] === "S.") {
            answered = true;
            break;
          }
        }
        const attempt = (attempts.get(client) ?? 0) + 1;
        attempts.set(client, attempt);
        syn = { t, port: client, answered, queue: fifo.length, attempt };
        syns.push(syn);
        if (cur.get(cs) !== "SYN_SENT") set(cs, "SYN_SENT", t);
        if (answered && cur.get(ss) !== "SYN_RECV") set(ss, "SYN_RECV", t);
      } else if (flags === "S.") {
        set(cs, "ESTABLISHED", t);
      } else {
        let finAcked = false;
        const pending = finSeq.get(peer);
        if (pending !== undefined && acks(ack, pending)) {
          finAcked = true;
          finSeq.delete(peer);
          const st = cur.get(peer);
          if (st === "FIN_WAIT1") set(peer, flags.includes("F") ? "TIME_WAIT" : "FIN_WAIT2", t);
          else if (st === "CLOSING") set(peer, "TIME_WAIT", t);
          else if (st === "LAST_ACK") set(peer, null, t);
        }
        if (toServer && cur.get(ss) === "SYN_RECV" && !flags.includes("F")) {
          set(ss, "ESTABLISHED", t, true);
          fifo.push(client);
          queue.push([t, fifo.length]);
        }
        if (flags.includes("F")) {
          finSeq.set(me, seq + len);
          const mine = cur.get(me);
          if (mine && CLOSING_ON_SEND[mine]) set(me, CLOSING_ON_SEND[mine], t);
          const theirs = cur.get(peer);
          if (theirs === "ESTABLISHED") set(peer, "CLOSE_WAIT", t);
          else if (theirs === "FIN_WAIT2") set(peer, "TIME_WAIT", t);
          else if (theirs === "FIN_WAIT1" && !finAcked) set(peer, "CLOSING", t);
        }
      }
    }
    effects.set(`${it.kind === "pkt" ? "p" : "c"}${it.i}`, { changes, queue: fifo.length, took, syn });
  }
  for (const list of sockets.values()) {
    const last = list[list.length - 1];
    if (last && last.t1 === Infinity) last.t1 = sc.end;
  }

  // The events a reader steps through: every segment, and every call. A call
  // that blocked (a segment arrived while it was inside the kernel, or it
  // took over a millisecond) gives two events, entry and return.
  const events: Event[] = [];
  let q = 0;
  const raw: { t: number; order: number; ev: Omit<Event, "queue"> & { queue?: number } }[] = [];
  sc.packets.forEach((p, i) => {
    const e = effects.get(`p${i}`)!;
    raw.push({ t: p[0], order: 1, ev: { t: p[0], kind: "pkt", index: i, changes: e.changes, queue: e.queue, syn: e.syn } });
  });
  sc.calls.forEach((c, i) => {
    if (c[1] === "bind") return;
    const [, call, t0, t1] = c;
    const e = effects.get(`c${i}`);
    const blocked = t1 === null || t1 - t0 > 1000 || sc.packets.some((p) => p[0] > t0 && p[0] < t1);
    if (call === "listen" || !blocked) {
      raw.push({ t: t1 ?? t0, order: 2, ev: { t: t1 ?? t0, kind: "call", index: i, changes: e?.changes ?? [], queue: e?.queue, took: e?.took } });
    } else {
      raw.push({ t: t0, order: 0, ev: { t: t0, kind: "enter", index: i, changes: [] } });
      if (t1 !== null) raw.push({ t: t1, order: 2, ev: { t: t1, kind: "return", index: i, changes: e?.changes ?? [], queue: e?.queue, took: e?.took } });
    }
  });
  raw.sort((a, b) => a.t - b.t || a.order - b.order);
  for (const r of raw) {
    if (r.ev.queue !== undefined) q = r.ev.queue;
    events.push({ ...r.ev, queue: q } as Event);
  }
  return { sc, sockets, queue, syns, events, clients };
}

/** The interval a socket is in at time t (end-inclusive at the cut), or null. */
export function stateAt(r: Replay, sock: string, t: number): Interval | null {
  for (const iv of r.sockets.get(sock) ?? []) if (iv.t0 <= t && t < iv.t1) return iv;
  return null;
}

export function queueAt(r: Replay, t: number): number {
  let n = 0;
  for (const [tq, v] of r.queue) {
    if (tq > t) break;
    n = v;
  }
  return n;
}

/** SYNs the listener dropped up to and including time t. */
export function dropsBy(r: Replay, t: number): number {
  return r.syns.filter((s) => !s.answered && s.t <= t).length;
}

export function scenarioKey(preset: string, backlog: number): string {
  return preset === "overflow" ? `overflow-b${backlog}` : "lifecycle";
}
