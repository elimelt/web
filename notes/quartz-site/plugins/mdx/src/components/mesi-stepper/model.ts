// A directory-based coherence protocol for one cache line shared by 2 to 4
// cores, in four variants: MSI, MESI, MOESI and MESIF. Each operation (a
// core's load, store or eviction) runs to completion before the next one
// starts, so the model has only stable states; it records the request, the
// messages a three-hop directory protocol sends, where the data came from,
// and which copies were invalidated. Every store writes a new version of the
// line, so the tests can check that each load returns the latest version.
// No DOM access, so render.ts and the tests can run it.

export type Protocol = "MSI" | "MESI" | "MOESI" | "MESIF";
export type State = "M" | "O" | "E" | "S" | "F" | "I";
export type Op = "load" | "store" | "evict";

export const PROTOCOLS: Protocol[] = ["MSI", "MESI", "MOESI", "MESIF"];
export const STATE_NAME: Record<State, string> = {
  M: "Modified",
  O: "Owned",
  E: "Exclusive",
  S: "Shared",
  F: "Forward",
  I: "Invalid",
};
/** Cores that may supply data to a reader: the directory's owner field. */
const OWNER_STATES: State[] = ["M", "O", "E", "F"];
/** The directory; a message endpoint, never a core index. */
export const DIR = -1;

export interface Msg {
  from: number;
  to: number;
  kind: string;
}

export type Kind = "hit" | "silent-upgrade" | "miss" | "upgrade" | "evict" | "silent-evict" | "noop";

export interface Event {
  core: number;
  op: Op;
  kind: Kind;
  /** The state of the requesting core before and after the operation. */
  before: State;
  after: State;
  /** Where the data came from on a miss: a core index, DIR for memory, or null. */
  source: number | null;
  /** The previous owner's state change, when a forwarded request changed it. */
  ownerChange: { core: number; from: State; to: State } | null;
  /** Copies that held the line and were invalidated. */
  invalidated: number[];
  /** Cores sent an Inv although they no longer held the line (silent eviction). */
  stale: number[];
  writeback: boolean;
  msgs: Msg[];
  /** The version the operation read or wrote, or null for an eviction. */
  version: number | null;
}

export interface Counts {
  messages: number;
  invalidations: number;
  fromCache: number;
  fromMemory: number;
  writebacks: number;
}

export interface Machine {
  protocol: Protocol;
  n: number;
  state: State[];
  /** The version each core holds, or null when its copy is invalid. */
  version: (number | null)[];
  memory: number;
  latest: number;
  /** Directory: the core in M, O, E or F (or -1), and the cores it lists as sharers. */
  owner: number;
  sharers: Set<number>;
  trace: Event[];
  counts: Counts;
}

export function fresh(protocol: Protocol, n: number): Machine {
  return {
    protocol,
    n,
    state: Array<State>(n).fill("I"),
    version: Array<number | null>(n).fill(null),
    memory: 0,
    latest: 0,
    owner: -1,
    sharers: new Set(),
    trace: [],
    counts: { messages: 0, invalidations: 0, fromCache: 0, fromMemory: 0, writebacks: 0 },
  };
}

export const statesOf = (p: Protocol): State[] =>
  ({ MSI: ["M", "S", "I"], MESI: ["M", "E", "S", "I"], MOESI: ["M", "O", "E", "S", "I"], MESIF: ["M", "E", "S", "F", "I"] })[p] as State[];

/** Whether an operation would do anything (an eviction of an Invalid line does not). */
export const canApply = (m: Machine, c: number, op: Op): boolean => op !== "evict" || m.state[c] !== "I";

export function apply(m: Machine, c: number, op: Op): Event {
  const st = m.state;
  const p = m.protocol;
  const before = st[c];
  const ev: Event = {
    core: c,
    op,
    kind: "hit",
    before,
    after: before,
    source: null,
    ownerChange: null,
    invalidated: [],
    stale: [],
    writeback: false,
    msgs: [],
    version: null,
  };
  const send = (from: number, to: number, kind: string) => ev.msgs.push({ from, to, kind });
  const invalidate = (t: number) => {
    send(DIR, t, "Inv");
    if (st[t] !== "I") ev.invalidated.push(t);
    else ev.stale.push(t);
    st[t] = "I";
    m.version[t] = null;
  };
  const writeBack = (from: number) => {
    ev.writeback = true;
    m.memory = m.version[from] as number;
  };

  if (op === "load") {
    if (before !== "I") {
      ev.version = m.version[c];
    } else {
      ev.kind = "miss";
      send(c, DIR, "GetS");
      const o = m.owner;
      if (o >= 0) {
        const os = st[o];
        let next: State;
        if (p === "MOESI") next = os === "E" ? "S" : "O";
        else next = "S";
        send(DIR, o, "Fwd-GetS");
        send(o, c, "Data");
        if (os === "M" && p !== "MOESI") {
          send(o, DIR, "Data");
          writeBack(o);
        }
        ev.source = o;
        ev.ownerChange = { core: o, from: os, to: next };
        st[o] = next;
        m.version[c] = m.version[o];
        if (next === "S") {
          m.owner = -1;
          m.sharers.add(o);
        }
        if (p === "MESIF") {
          st[c] = "F";
          m.owner = c;
        } else {
          st[c] = "S";
          m.sharers.add(c);
        }
      } else {
        send(DIR, c, "Data");
        ev.source = DIR;
        m.version[c] = m.memory;
        m.sharers.delete(c);
        const shared = m.sharers.size > 0;
        if (p === "MSI" || (shared && p !== "MESIF")) {
          st[c] = "S";
          m.sharers.add(c);
        } else {
          st[c] = shared ? "F" : "E";
          m.owner = c;
        }
      }
      ev.version = m.version[c];
    }
  } else if (op === "store") {
    if (before === "M") {
      ev.kind = "hit";
    } else if (before === "E") {
      ev.kind = "silent-upgrade";
    } else {
      const targets = [...m.sharers].filter((t) => t !== c).sort((a, b) => a - b);
      if (before === "I") {
        ev.kind = "miss";
        send(c, DIR, "GetM");
        const o = m.owner;
        if (o >= 0) {
          send(DIR, o, "Fwd-GetM");
          send(o, c, "Data");
          ev.source = o;
          ev.ownerChange = { core: o, from: st[o], to: "I" };
          ev.invalidated.push(o);
          st[o] = "I";
          m.version[o] = null;
          targets.forEach(invalidate);
          if (targets.length) send(DIR, c, "Ack-count");
        } else {
          send(DIR, c, "Data");
          ev.source = DIR;
          targets.forEach(invalidate);
        }
      } else {
        // S, O or F: the core has the data and needs only ownership.
        ev.kind = "upgrade";
        send(c, DIR, "Upgrade");
        if (m.owner >= 0 && m.owner !== c) targets.push(m.owner);
        targets.sort((a, b) => a - b).forEach(invalidate);
        send(DIR, c, "Ack-count");
      }
      for (const t of [...ev.invalidated, ...ev.stale]) if (t !== ev.ownerChange?.core) send(t, c, "Inv-Ack");
      m.owner = c;
      m.sharers.clear();
    }
    m.latest += 1;
    m.version[c] = m.latest;
    st[c] = "M";
    m.owner = c;
    ev.version = m.latest;
  } else {
    if (before === "I") {
      ev.kind = "noop";
    } else if (before === "S") {
      ev.kind = "silent-evict";
    } else {
      ev.kind = "evict";
      const dirty = before === "M" || before === "O";
      send(c, DIR, `Put${before}`);
      if (dirty) writeBack(c);
      send(DIR, c, "Put-Ack");
      m.owner = -1;
    }
    st[c] = "I";
    m.version[c] = null;
  }

  ev.after = st[c];
  const k = m.counts;
  k.messages += ev.msgs.length;
  k.invalidations += ev.invalidated.length;
  if (ev.source === DIR) k.fromMemory += 1;
  else if (ev.source !== null) k.fromCache += 1;
  if (ev.writeback) k.writebacks += 1;
  m.trace.push(ev);
  return ev;
}

export interface Step {
  core: number;
  op: Op;
}

export function run(protocol: Protocol, n: number, steps: Step[]): Machine {
  const m = fresh(protocol, n);
  for (const s of steps) if (canApply(m, s.core, s.op)) apply(m, s.core, s.op);
  return m;
}

export interface Preset {
  label: string;
  protocol: Protocol;
  cores: number;
  script: Step[];
}

const L = (core: number): Step => ({ core, op: "load" });
const W = (core: number): Step => ({ core, op: "store" });

export const PRESETS: Record<string, Preset> = {
  upgrade: { label: "Three readers, then a write", protocol: "MESI", cores: 3, script: [L(0), L(1), L(2), W(0)] },
  private: { label: "One core reads and writes a private line", protocol: "MSI", cores: 2, script: [L(0), W(0), L(0), W(0)] },
  producer: {
    label: "A producer writes, two consumers read",
    protocol: "MESI",
    cores: 3,
    script: [W(0), L(1), L(2), W(0), L(1), L(2)],
  },
};

export const presetKey = (p: unknown): string => (typeof p === "string" && p in PRESETS ? p : "upgrade");
export const protocolKey = (p: unknown, fallback: Protocol): Protocol =>
  typeof p === "string" && (PROTOCOLS as string[]).includes(p) ? (p as Protocol) : fallback;

const who = (x: number): string => (x === DIR ? "the directory" : `core ${x}`);
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const list = (xs: number[]): string =>
  xs.length === 1 ? `core ${xs[0]}` : `cores ${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** One or two sentences that say what the last operation did. */
export function describe(e: Event | undefined): string {
  if (!e) return "No operations yet. The line is Invalid in every cache, and memory holds version 0.";
  const verb = e.op === "load" ? "loads" : e.op === "store" ? "stores" : "evicts the line";
  const head = `Core ${e.core} ${verb}`;
  const inv = e.invalidated.filter((t) => t !== e.ownerChange?.core);
  const invText = inv.length ? ` The directory invalidates the ${inv.length > 1 ? "copies" : "copy"} in ${list(inv)}.` : "";
  const staleText = e.stale.length
    ? ` ${cap(list(e.stale))} dropped ${e.stale.length > 1 ? "their" : "its"} Shared copy without telling the directory, so ${e.stale.length > 1 ? "they still receive" : "it still receives"} an Inv and must acknowledge it.`
    : "";
  switch (e.kind) {
    case "hit":
      return `${head}: hit in state ${e.before}; no messages.`;
    case "silent-upgrade":
      return `${head}: the line is Exclusive, so it becomes Modified without any message.`;
    case "noop":
      return `${head}: the line is already Invalid.`;
    case "silent-evict":
      return `${head}: a Shared copy is dropped without a message, and the directory still lists core ${e.core} as a sharer.`;
    case "evict":
      return `${head}: ${e.before} copy, so it sends Put${e.before}${e.writeback ? " with the dirty data, which memory now holds" : ""}.`;
    case "upgrade":
      return e.invalidated.length + e.stale.length
        ? `${head}: it holds the data in ${e.before}, so it asks only for ownership (Upgrade).${invText}${staleText} It writes once every acknowledgement has arrived.`
        : `${head}: it holds the data in ${e.before}, so it asks only for ownership (Upgrade). No other cache holds the line, and the directory's reply lets the store complete.`;
    case "miss": {
      const req = e.op === "load" ? "GetS" : "GetM";
      let src: string;
      if (e.source === DIR) src = " Memory supplies the data.";
      else {
        const oc = e.ownerChange!;
        const fate = oc.from === oc.to ? `keeps it in ${oc.to}` : `moves to ${oc.to}`;
        src = ` The directory forwards it to ${who(oc.core)}, which holds it in ${oc.from}, sends the data, and ${fate}${e.writeback ? "; the dirty data is also written back to memory" : ""}.`;
      }
      const end = e.op === "load" ? ` Core ${e.core} ends in ${e.after}${e.after === "F" ? ", the copy that answers the next reader" : ""}.` : "";
      return `${head}: miss, ${req} to the directory.${src}${invText}${staleText}${end}`;
    }
  }
}

/** Checks the coherence invariants; returns a list of violations (empty when the state is coherent). */
export function violations(m: Machine): string[] {
  const out: string[] = [];
  const valid = m.state.map((s, c) => (s !== "I" ? c : -1)).filter((c) => c >= 0);
  const owners = valid.filter((c) => OWNER_STATES.includes(m.state[c]));
  if (owners.length > 1) out.push(`two owners: ${owners.join(", ")}`);
  for (const c of valid) {
    const s = m.state[c];
    if ((s === "M" || s === "E") && valid.length > 1) out.push(`core ${c} in ${s} with other copies`);
    if (m.version[c] !== m.latest) out.push(`core ${c} holds stale version ${m.version[c]}`);
    if (!statesOf(m.protocol).includes(s)) out.push(`state ${s} not in ${m.protocol}`);
  }
  const dirty = valid.some((c) => m.state[c] === "M" || m.state[c] === "O");
  if (!dirty && m.memory !== m.latest) out.push(`memory stale (${m.memory} < ${m.latest}) with no dirty copy`);
  if (m.owner !== (owners[0] ?? -1)) out.push(`directory owner ${m.owner}, actual ${owners[0] ?? -1}`);
  for (const c of valid) if (m.state[c] === "S" && !m.sharers.has(c)) out.push(`core ${c} shares but is not listed`);
  return out;
}
