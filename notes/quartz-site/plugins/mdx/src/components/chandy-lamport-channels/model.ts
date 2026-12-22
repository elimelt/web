// The Chandy-Lamport snapshot protocol on three processes that transfer
// money, with the reader as the scheduler: every send, every delivery and the
// initiating record are actions the reader picks. Each directed channel is a
// queue. With FIFO delivery only its head can be delivered; without it, any
// message in it.
//
// The model keeps each process's history of sends and receives, so the
// recorded state can be checked as a cut: a process's recorded state is the
// prefix of its history before it recorded. Marker sends and receipts are
// protocol steps, not events of the computation.
//
// Nothing here touches the DOM.

import { mulberry32 } from "../../shared/random";

export const PROCS = 3;
export const START_BALANCES = [90, 85, 95];
/** Transfers in flight at the start: [from, to, amount]. Sent before any recorded state. */
export const START_FLIGHT: [number, number, number][] = [
  [0, 1, 10],
  [1, 2, 15],
  [2, 0, 5],
];
export const TOTAL = START_BALANCES.reduce((a, b) => a + b, 0) + START_FLIGHT.reduce((a, f) => a + f[2], 0);
export const SEED = 11;

/** Channel index of from -> to. */
export const chan = (from: number, to: number): number => from * (PROCS - 1) + (to > from ? to - 1 : to);
export const CHANNELS: [number, number][] = [];
for (let i = 0; i < PROCS; i++) for (let j = 0; j < PROCS; j++) if (i !== j) CHANNELS[chan(i, j)] = [i, j];

export interface Message {
  id: number;
  from: number;
  to: number;
  amount: number;
  /** 1-based index of the send in the sender's history; 0 if sent before the start. */
  sendIdx: number;
  /** 1-based index of the receive in the receiver's history, or null while in flight. */
  recvIdx: number | null;
  /** The sender had recorded its state when it sent this. */
  afterRecord: boolean;
}

export type Item = { kind: "money"; msg: number } | { kind: "marker"; from: number };

export interface ChannelRecord {
  /** Recording: the receiver has recorded and this channel's marker has not arrived. */
  open: boolean;
  done: boolean;
  msgs: number[];
}

export interface State {
  fifo: boolean;
  balances: number[];
  queues: Item[][];
  msgs: Message[];
  /** Number of sends and receives in each process's history. */
  events: number[];
  /** Each process's recorded balance and history length, or null. */
  recorded: ({ balance: number; events: number } | null)[];
  channels: ChannelRecord[];
  /** How many amounts the deterministic sequence has given out. */
  draws: number;
  /** The reader's actions, so a state can be rebuilt. */
  log: Action[];
}

export type Action =
  | { kind: "send"; from: number; to: number }
  | { kind: "record"; p: number }
  | { kind: "deliver"; ch: number; index: number };

export function initial(fifo = true): State {
  const s: State = {
    fifo,
    balances: [...START_BALANCES],
    queues: CHANNELS.map(() => []),
    msgs: [],
    events: new Array(PROCS).fill(0),
    recorded: new Array(PROCS).fill(null),
    channels: CHANNELS.map(() => ({ open: false, done: false, msgs: [] })),
    draws: 0,
    log: [],
  };
  for (const [from, to, amount] of START_FLIGHT) {
    s.msgs.push({ id: s.msgs.length, from, to, amount, sendIdx: 0, recvIdx: null, afterRecord: false });
    s.queues[chan(from, to)].push({ kind: "money", msg: s.msgs.length - 1 });
  }
  return s;
}

/** The amount of the n-th transfer: 1 to 30, from a fixed seed. */
export function amountAt(n: number): number {
  const r = mulberry32(SEED + 7919 * n);
  return 1 + Math.floor(r() * 30);
}

const clone = (s: State): State => ({
  fifo: s.fifo,
  balances: [...s.balances],
  queues: s.queues.map((q) => [...q]),
  msgs: s.msgs.map((m) => ({ ...m })),
  events: [...s.events],
  recorded: s.recorded.map((r) => (r ? { ...r } : null)),
  channels: s.channels.map((c) => ({ ...c, msgs: [...c.msgs] })),
  draws: s.draws,
  log: [...s.log],
});

/** Record p's state, then send a marker on each outgoing channel and start recording the incoming ones except `except`. */
function recordAt(s: State, p: number, except: number | null): void {
  s.recorded[p] = { balance: s.balances[p], events: s.events[p] };
  for (let q = 0; q < PROCS; q++) {
    if (q === p) continue;
    s.queues[chan(p, q)].push({ kind: "marker", from: p });
    const c = chan(q, p);
    if (c === except) s.channels[c] = { open: false, done: true, msgs: [] };
    else s.channels[c].open = true;
  }
}

export function canSend(s: State, from: number, to: number): boolean {
  return from !== to && s.balances[from] >= amountAt(s.draws);
}
/** Any process that has not recorded may record spontaneously, which starts (or joins) the snapshot. */
export const canRecord = (s: State, p: number): boolean => s.recorded[p] === null;
export const canDeliver = (s: State, ch: number, index: number): boolean => index >= 0 && index < s.queues[ch].length && (!s.fifo || index === 0);

/** Applies an action, or returns null if it is not allowed. */
export function apply(state: State, act: Action): State | null {
  if (act.kind === "send" && !canSend(state, act.from, act.to)) return null;
  if (act.kind === "record" && !canRecord(state, act.p)) return null;
  if (act.kind === "deliver" && !canDeliver(state, act.ch, act.index)) return null;
  const s = clone(state);
  s.log.push(act);
  if (act.kind === "send") {
    const amount = amountAt(s.draws);
    s.draws += 1;
    s.balances[act.from] -= amount;
    s.events[act.from] += 1;
    s.msgs.push({ id: s.msgs.length, from: act.from, to: act.to, amount, sendIdx: s.events[act.from], recvIdx: null, afterRecord: s.recorded[act.from] !== null });
    s.queues[chan(act.from, act.to)].push({ kind: "money", msg: s.msgs.length - 1 });
  } else if (act.kind === "record") {
    recordAt(s, act.p, null);
  } else {
    const [item] = s.queues[act.ch].splice(act.index, 1);
    const [, to] = CHANNELS[act.ch];
    if (item.kind === "money") {
      const m = s.msgs[item.msg];
      s.balances[to] += m.amount;
      s.events[to] += 1;
      m.recvIdx = s.events[to];
      if (s.channels[act.ch].open) s.channels[act.ch].msgs.push(m.id);
    } else if (s.recorded[to] === null) {
      recordAt(s, to, act.ch);
    } else {
      s.channels[act.ch].open = false;
      s.channels[act.ch].done = true;
    }
  }
  return s;
}

export function replay(actions: Action[], fifo = true): State {
  let s = initial(fifo);
  for (const a of actions) {
    const t = apply(s, a);
    if (!t) throw new Error(`not allowed: ${JSON.stringify(a)}`);
    s = t;
  }
  return s;
}

export const started = (s: State): boolean => s.recorded.some((r) => r !== null);
export const complete = (s: State): boolean => s.recorded.every((r) => r !== null) && s.channels.every((c) => c.done);
export const inFlight = (s: State): number => s.queues.flat().reduce((a, it) => a + (it.kind === "money" ? s.msgs[it.msg].amount : 0), 0);

export interface Snapshot {
  balances: number;
  channels: number;
  total: number;
  /** Received inside the recorded cut, sent outside it: counted twice. */
  orphans: number[];
  /** Sent inside the cut and received outside it, but missing from the recorded channel state. */
  missed: number[];
  /** Recorded in a channel state although sent after its sender recorded: counted twice. */
  phantom: number[];
  consistent: boolean;
}

/** The recorded global state, once every process has recorded. */
export function snapshot(s: State): Snapshot | null {
  if (s.recorded.some((r) => r === null)) return null;
  const rec = s.recorded as { balance: number; events: number }[];
  const inCut = (p: number, idx: number | null) => idx !== null && idx <= rec[p].events;
  const recordedMsgs = new Set(s.channels.flatMap((c) => c.msgs));
  const orphans: number[] = [];
  const missed: number[] = [];
  const phantom: number[] = [];
  for (const m of s.msgs) {
    const sent = m.sendIdx === 0 || inCut(m.from, m.sendIdx);
    const recvd = inCut(m.to, m.recvIdx);
    if (recvd && !sent) orphans.push(m.id);
    if (sent && !recvd && !recordedMsgs.has(m.id) && complete(s)) missed.push(m.id);
    if (!sent && recordedMsgs.has(m.id)) phantom.push(m.id);
  }
  const balances = rec.reduce((a, r) => a + r.balance, 0);
  const channels = s.channels.reduce((a, c) => a + c.msgs.reduce((b, id) => b + s.msgs[id].amount, 0), 0);
  return { balances, channels, total: balances + channels, orphans, missed, phantom, consistent: orphans.length === 0 };
}
