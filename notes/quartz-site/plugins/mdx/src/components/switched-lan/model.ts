// A switched LAN of learning bridges, with the IEEE 802.1D (1998) spanning
// tree protocol as the Linux bridge implements it (net/bridge/br_stp.c,
// br_stp_timer.c, br_stp_if.c in Linux 6.18), and a frame-forwarding model
// for MAC learning and flooding. No DOM: the figure, its build-time render
// and the tests all run this code.
//
// Times are integer milliseconds. BPDUs are delivered in FIFO order with no
// propagation delay, which matches veth links to within microseconds.

export type PortState = "disabled" | "listening" | "learning" | "forwarding" | "blocking";

export interface SwitchDef {
  name: string;
  /** Bridge ID; lower wins. Linux compares priority, then MAC. */
  id: number;
}
export interface LinkDef {
  a: string;
  b: string;
  cost: number;
}
export interface HostDef {
  name: string;
  sw: string;
}
export interface Topology {
  switches: SwitchDef[];
  links: LinkDef[];
  hosts: HostDef[];
}

/** The LAN of the note and of the Linux experiment (switching-experiments/topology.py). */
export const LAN: Topology = {
  switches: [
    { name: "S1", id: 4096 },
    { name: "S2", id: 8192 },
    { name: "S3", id: 12288 },
    { name: "S4", id: 16384 },
  ],
  links: [
    { a: "S1", b: "S2", cost: 4 },
    { a: "S1", b: "S3", cost: 4 },
    { a: "S2", b: "S3", cost: 4 },
    { a: "S3", b: "S4", cost: 4 },
    { a: "S2", b: "S4", cost: 19 },
  ],
  hosts: [
    { name: "A", sw: "S4" },
    { name: "B", sw: "S2" },
    { name: "C", sw: "S3" },
  ],
};

export const HELLO = 2000;
export const MAX_AGE = 20000;
export const FWD_DELAY = 15000;
export const HOLD = 1000;
/** Linux's MESSAGE_AGE_INCR, (HZ/256)+1 jiffies: one 4 ms jiffy at HZ=250. */
export const AGE_INCR = 4;
/** Path cost of a host port (a veth reports 10 Gb/s: cost 2). */
export const HOST_COST = 2;

export interface Port {
  sw: number;
  /** Port number on its switch, from 1, in the order the ports were added. */
  no: number;
  /** Linux port ID: (priority 32 << 10) | port number. */
  id: number;
  cost: number;
  /** Index into topology.links, or -1 for a host port. */
  link: number;
  /** For a link port, the port at the other end. */
  peer: number;
  /** For a host port, the host's index. */
  host: number;
}

export interface Net {
  topo: Topology;
  ports: Port[];
  /** Port indices of each switch, in port-number order. */
  byS: number[][];
  /** For each link, the port index at its a end and at its b end. */
  linkPorts: [number, number][];
}

export function build(topo: Topology): Net {
  const idx = new Map(topo.switches.map((s, i) => [s.name, i]));
  const ports: Port[] = [];
  const byS: number[][] = topo.switches.map(() => []);
  const add = (sw: number, cost: number, link: number, host: number) => {
    const p: Port = { sw, no: byS[sw].length + 1, id: 0, cost, link, peer: -1, host };
    p.id = (32 << 10) | p.no;
    byS[sw].push(ports.length);
    ports.push(p);
    return ports.length - 1;
  };
  const linkPorts: [number, number][] = topo.links.map((l, i) => {
    const pa = add(idx.get(l.a)!, l.cost, i, -1);
    const pb = add(idx.get(l.b)!, l.cost, i, -1);
    ports[pa].peer = pb;
    ports[pb].peer = pa;
    return [pa, pb];
  });
  topo.hosts.forEach((h, i) => add(idx.get(h.sw)!, HOST_COST, -1, i));
  return { topo, ports, byS, linkPorts };
}

// ---------------------------------------------------------------------------
// Spanning tree

interface Bpdu {
  root: number;
  cost: number;
  bridge: number;
  port: number;
  age: number;
}

export interface PortStp {
  state: PortState;
  dRoot: number;
  dCost: number;
  dBridge: number;
  dPort: number;
  /** jiffies - message age when the stored information was recorded. */
  dAge: number;
  ageTimer: number | null;
  fwdTimer: number | null;
  holdTimer: number | null;
  pending: boolean;
}

export interface BridgeStp {
  id: number;
  root: number;
  cost: number;
  /** Port index of the root port, or -1. */
  rootPort: number;
  helloTimer: number | null;
}

/** A change a reader can see: a port's state, or a bridge's root, cost or root port. */
export interface Change {
  t: number;
  kind: "port" | "bridge";
  /** Port index (kind "port") or switch index (kind "bridge"). */
  at: number;
  from: string;
  to: string;
  /** What caused it: the timer or message behind the change. */
  cause: string;
}

export class Stp {
  net: Net;
  now = 0;
  ports: PortStp[];
  bridges: BridgeStp[];
  changes: Change[] = [];
  /** Total BPDUs sent, for the narration. */
  sent = 0;
  private queue: { to: number; b: Bpdu }[] = [];
  private cause = "";

  constructor(net: Net) {
    this.net = net;
    this.bridges = net.topo.switches.map((s) => ({ id: s.id, root: s.id, cost: 0, rootPort: -1, helloTimer: null }));
    this.ports = net.ports.map(() => ({
      state: "disabled" as PortState,
      dRoot: 0,
      dCost: 0,
      dBridge: 0,
      dPort: 0,
      dAge: 0,
      ageTimer: null,
      fwdTimer: null,
      holdTimer: null,
      pending: false,
    }));
  }

  /** Bring every bridge up, then every port: br_stp_enable_bridge, br_stp_enable_port. */
  start(): void {
    this.cause = "start";
    this.bridges.forEach((b) => (b.helloTimer = this.now + HELLO));
    this.net.byS.forEach((ps) => ps.forEach((p) => this.enablePort(p)));
  }

  private setState(p: number, s: PortState) {
    const old = this.ports[p].state;
    if (old === s) return;
    this.ports[p].state = s;
    this.changes.push({ t: this.now, kind: "port", at: p, from: old, to: s, cause: this.cause });
  }

  private bridgeSig(sw: number) {
    const b = this.bridges[sw];
    return `${b.root}|${b.cost}|${b.rootPort}`;
  }

  private noteBridge(sw: number, before: string) {
    const after = this.bridgeSig(sw);
    if (after !== before) this.changes.push({ t: this.now, kind: "bridge", at: sw, from: before, to: after, cause: this.cause });
  }

  isRoot(sw: number) {
    const b = this.bridges[sw];
    return b.root === b.id;
  }

  isDesignated(p: number) {
    const ps = this.ports[p];
    return ps.dBridge === this.bridges[this.net.ports[p].sw].id && ps.dPort === this.net.ports[p].id;
  }

  private becomeDesignated(p: number) {
    const b = this.bridges[this.net.ports[p].sw];
    const ps = this.ports[p];
    ps.dRoot = b.root;
    ps.dCost = b.cost;
    ps.dBridge = b.id;
    ps.dPort = this.net.ports[p].id;
  }

  private enablePort(p: number) {
    this.becomeDesignated(p);
    this.setState(p, "blocking");
    this.ports[p].pending = false;
    this.stateSelection(this.net.ports[p].sw);
  }

  private shouldBeRootPort(p: number, rp: number) {
    const ps = this.ports[p];
    const port = this.net.ports[p];
    const b = this.bridges[port.sw];
    if (ps.state === "disabled" || this.isDesignated(p)) return false;
    if (b.id <= ps.dRoot) return false;
    if (rp < 0) return true;
    const r = this.ports[rp];
    if (ps.dRoot !== r.dRoot) return ps.dRoot < r.dRoot;
    const c1 = ps.dCost + port.cost;
    const c2 = r.dCost + this.net.ports[rp].cost;
    if (c1 !== c2) return c1 < c2;
    if (ps.dBridge !== r.dBridge) return ps.dBridge < r.dBridge;
    if (ps.dPort !== r.dPort) return ps.dPort < r.dPort;
    return port.id < this.net.ports[rp].id;
  }

  private rootSelection(sw: number) {
    let rp = -1;
    for (const p of this.net.byS[sw]) if (this.shouldBeRootPort(p, rp)) rp = p;
    const b = this.bridges[sw];
    b.rootPort = rp;
    if (rp < 0) {
      b.root = b.id;
      b.cost = 0;
    } else {
      b.root = this.ports[rp].dRoot;
      b.cost = this.ports[rp].dCost + this.net.ports[rp].cost;
    }
  }

  private shouldBeDesignated(p: number) {
    const ps = this.ports[p];
    const b = this.bridges[this.net.ports[p].sw];
    if (this.isDesignated(p)) return true;
    if (ps.dRoot !== b.root) return true;
    if (b.cost !== ps.dCost) return b.cost < ps.dCost;
    if (b.id !== ps.dBridge) return b.id < ps.dBridge;
    return this.net.ports[p].id < ps.dPort;
  }

  private configurationUpdate(sw: number) {
    this.rootSelection(sw);
    for (const p of this.net.byS[sw]) {
      if (this.ports[p].state !== "disabled" && this.shouldBeDesignated(p)) this.becomeDesignated(p);
    }
  }

  private makeForwarding(p: number) {
    if (this.ports[p].state !== "blocking") return;
    this.setState(p, "listening");
    this.ports[p].fwdTimer = this.now + FWD_DELAY;
  }

  private makeBlocking(p: number) {
    const s = this.ports[p].state;
    if (s !== "disabled" && s !== "blocking") {
      this.setState(p, "blocking");
      this.ports[p].fwdTimer = null;
    }
  }

  private stateSelection(sw: number) {
    for (const p of this.net.byS[sw]) {
      const ps = this.ports[p];
      if (ps.state === "disabled") continue;
      if (p === this.bridges[sw].rootPort) {
        ps.pending = false;
        this.makeForwarding(p);
      } else if (this.isDesignated(p)) {
        ps.ageTimer = null;
        this.makeForwarding(p);
      } else {
        ps.pending = false;
        this.makeBlocking(p);
      }
    }
  }

  private transmit(p: number) {
    const ps = this.ports[p];
    if (ps.holdTimer !== null) {
      ps.pending = true;
      return;
    }
    const sw = this.net.ports[p].sw;
    const b = this.bridges[sw];
    const age = this.isRoot(sw) ? 0 : this.now - this.ports[b.rootPort].dAge + AGE_INCR;
    if (age >= MAX_AGE) return;
    this.sent++;
    const peer = this.net.ports[p].peer;
    if (peer >= 0) this.queue.push({ to: peer, b: { root: b.root, cost: b.cost, bridge: b.id, port: this.net.ports[p].id, age } });
    ps.pending = false;
    ps.holdTimer = this.now + HOLD;
  }

  private configGeneration(sw: number) {
    for (const p of this.net.byS[sw]) {
      if (this.ports[p].state !== "disabled" && this.isDesignated(p)) this.transmit(p);
    }
  }

  private supersedes(p: number, m: Bpdu) {
    const ps = this.ports[p];
    if (m.root !== ps.dRoot) return m.root < ps.dRoot;
    if (m.cost !== ps.dCost) return m.cost < ps.dCost;
    if (m.bridge !== ps.dBridge) return m.bridge < ps.dBridge;
    if (m.bridge !== this.bridges[this.net.ports[p].sw].id) return true;
    return m.port <= ps.dPort;
  }

  private becomeRootBridge(sw: number) {
    this.bridges[sw].helloTimer = this.now + HELLO;
    this.configGeneration(sw);
  }

  private receive(p: number, m: Bpdu) {
    const ps = this.ports[p];
    if (ps.state === "disabled") return;
    const sw = this.net.ports[p].sw;
    const wasRoot = this.isRoot(sw);
    if (this.supersedes(p, m)) {
      ps.dRoot = m.root;
      ps.dCost = m.cost;
      ps.dBridge = m.bridge;
      ps.dPort = m.port;
      ps.dAge = this.now - m.age;
      ps.ageTimer = this.now + (MAX_AGE - m.age);
      this.configurationUpdate(sw);
      this.stateSelection(sw);
      if (!this.isRoot(sw) && wasRoot) this.bridges[sw].helloTimer = null;
      if (p === this.bridges[sw].rootPort) this.configGeneration(sw);
    } else if (this.isDesignated(p)) {
      this.transmit(p);
    }
  }

  private drain() {
    while (this.queue.length) {
      const { to, b } = this.queue.shift()!;
      const sw = this.net.ports[to].sw;
      const before = this.bridgeSig(sw);
      const name = this.net.topo.switches.find((s) => s.id === b.bridge)?.name ?? String(b.bridge);
      this.cause = `bpdu:${name}`;
      this.receive(to, b);
      this.noteBridge(sw, before);
    }
  }

  /** Fail a link: both ends lose carrier (br_stp_disable_port on each). */
  failLink(link: number): void {
    for (const p of this.net.linkPorts[link]) {
      const sw = this.net.ports[p].sw;
      const before = this.bridgeSig(sw);
      this.cause = "carrier";
      const wasRoot = this.isRoot(sw);
      this.becomeDesignated(p);
      this.setState(p, "disabled");
      const ps = this.ports[p];
      ps.pending = false;
      ps.ageTimer = ps.fwdTimer = ps.holdTimer = null;
      this.configurationUpdate(sw);
      this.stateSelection(sw);
      if (this.isRoot(sw) && !wasRoot) this.becomeRootBridge(sw);
      this.noteBridge(sw, before);
      this.drain();
    }
  }

  /** The earliest pending timer, or null. */
  nextTimer(): number | null {
    let t: number | null = null;
    const take = (x: number | null) => {
      if (x !== null && (t === null || x < t)) t = x;
    };
    for (const b of this.bridges) take(b.helloTimer);
    for (const p of this.ports) {
      take(p.ageTimer);
      take(p.fwdTimer);
      take(p.holdTimer);
    }
    return t;
  }

  /** Fire every timer due at the earliest pending time, in switch then port order. */
  private fireAt(t: number) {
    this.now = t;
    this.net.topo.switches.forEach((_, sw) => {
      const b = this.bridges[sw];
      if (b.helloTimer === t) {
        const before = this.bridgeSig(sw);
        this.cause = "hello";
        b.helloTimer = t + HELLO;
        this.configGeneration(sw);
        this.noteBridge(sw, before);
        this.drain();
      }
      for (const p of this.net.byS[sw]) {
        const ps = this.ports[p];
        if (ps.ageTimer === t) {
          ps.ageTimer = null;
          if (ps.state !== "disabled") {
            const before = this.bridgeSig(sw);
            this.cause = "max-age";
            const wasRoot = this.isRoot(sw);
            this.becomeDesignated(p);
            this.configurationUpdate(sw);
            this.stateSelection(sw);
            if (this.isRoot(sw) && !wasRoot) this.becomeRootBridge(sw);
            this.noteBridge(sw, before);
            this.drain();
          }
        }
        if (ps.fwdTimer === t) {
          ps.fwdTimer = null;
          this.cause = "forward-delay";
          if (ps.state === "listening") {
            this.setState(p, "learning");
            ps.fwdTimer = t + FWD_DELAY;
          } else if (ps.state === "learning") {
            this.setState(p, "forwarding");
          }
        }
        if (ps.holdTimer === t) {
          ps.holdTimer = null;
          if (ps.pending) {
            this.cause = "hold";
            this.transmit(p);
            this.drain();
          }
        }
      }
    });
  }

  /** Run every timer due up to and including t, then set the clock to t. */
  runUntil(t: number): void {
    for (let guard = 0; guard < 100000; guard++) {
      const n = this.nextTimer();
      if (n === null || n > t) break;
      this.fireAt(n);
    }
    this.now = t;
  }
}

/** Port role as 802.1D names it: root, designated, or alternate (blocked). */
export type Role = "root" | "designated" | "blocked" | "disabled";

export function role(stp: Stp, p: number): Role {
  const ps = stp.ports[p];
  if (ps.state === "disabled") return "disabled";
  if (stp.bridges[stp.net.ports[p].sw].rootPort === p) return "root";
  if (stp.isDesignated(p)) return "designated";
  return "blocked";
}

export interface Snapshot {
  t: number;
  state: PortState[];
  role: Role[];
  root: number[];
  cost: number[];
  rootPort: number[];
  /** Index of the first change after the previous snapshot, and one past the last. */
  from: number;
  to: number;
}

export function snapshot(stp: Stp, from: number): Snapshot {
  return {
    t: stp.now,
    state: stp.ports.map((p) => p.state),
    role: stp.net.ports.map((_, p) => role(stp, p)),
    root: stp.bridges.map((b) => b.root),
    cost: stp.bridges.map((b) => b.cost),
    rootPort: stp.bridges.map((b) => b.rootPort),
    from,
    to: stp.changes.length,
  };
}

export interface Run {
  net: Net;
  /** The failed link, or -1. */
  fail: number;
  failAt: number;
  end: number;
  /** One snapshot at start and after every instant at which something visible changed. */
  steps: Snapshot[];
  changes: Change[];
}

/**
 * Bring the LAN up at t = 0, fail `fail` at `failAt` ms (or never), and record
 * a snapshot at each instant where a port state or a bridge's root changed.
 */
export function runStp(topo: Topology, fail = -1, failAt = 41000, end = failAt + 60000): Run {
  const net = build(topo);
  const stp = new Stp(net);
  const steps: Snapshot[] = [];
  let mark = 0;
  const record = () => {
    if (stp.changes.length > mark) {
      steps.push(snapshot(stp, mark));
      mark = stp.changes.length;
    }
  };
  stp.start();
  record();
  let failed = fail < 0;
  for (let guard = 0; guard < 100000; guard++) {
    const n = stp.nextTimer();
    if (!failed && (n === null || n >= failAt)) {
      // the failure happens before any timer due at the same instant
      stp.runUntil(failAt - 1);
      stp.now = failAt;
      stp.failLink(fail);
      failed = true;
      record();
      continue;
    }
    if (n === null || n > end) break;
    stp.runUntil(n);
    record();
  }
  stp.runUntil(end);
  return { net, fail, failAt, end, steps, changes: stp.changes };
}

/** Port states after the tree has formed (40 s), as a frame-forwarding mask. */
export function convergedActive(topo: Topology): boolean[] {
  const net = build(topo);
  const stp = new Stp(net);
  stp.start();
  stp.runUntil(40000);
  return stp.ports.map((p) => p.state === "forwarding");
}

// ---------------------------------------------------------------------------
// Frame forwarding with MAC learning

/** One forwarding table per switch: source host index -> port index. */
export type Fdb = Map<number, number>[];

export const emptyFdb = (net: Net): Fdb => net.topo.switches.map(() => new Map());

export interface Hop {
  gen: number;
  link: number;
  /** Port index the copies left from. */
  from: number;
  copies: number;
}

export interface FrameResult {
  src: number;
  /** Destination host index, or -1 for broadcast. */
  dst: number;
  hops: Hop[];
  /** Copies delivered to each host. */
  delivered: number[];
  /** Copies in flight on inter-switch links after each generation. */
  inFlight: number[];
  /** Table entries written: [switch, host, port, previous port or -1]. */
  learned: [number, number, number, number][];
  /** Switches that flooded at least once, and that forwarded at least once from the table. */
  flooded: number[];
  forwarded: number[];
  /** True when copies were still in flight after maxGen generations. */
  unbounded: boolean;
}

/**
 * Send one frame from host `src` to host `dst` (-1: broadcast). Copies that
 * reach the same switch on the same port in the same generation behave
 * identically, so they are carried as a count. A port that is not active
 * (blocked by STP) neither receives nor sends data frames.
 */
export function sendFrame(net: Net, fdb: Fdb, active: boolean[], src: number, dst: number, maxGen = 10): FrameResult {
  const hostPort = (h: number) => net.ports.findIndex((p) => p.host === h);
  const res: FrameResult = { src, dst, hops: [], delivered: net.topo.hosts.map(() => 0), inFlight: [], learned: [], flooded: [], forwarded: [], unbounded: false };
  const flooded = new Set<number>();
  const forwarded = new Set<number>();
  let arrivals = new Map<number, number>([[hostPort(src), 1]]); // in-port -> copies
  for (let gen = 0; gen <= maxGen; gen++) {
    if (gen === maxGen) {
      res.unbounded = arrivals.size > 0;
      break;
    }
    const next = new Map<number, number>();
    const order = [...arrivals.keys()].sort((a, b) => a - b);
    for (const inP of order) {
      const copies = arrivals.get(inP)!;
      if (!active[inP]) continue;
      const sw = net.ports[inP].sw;
      const prev = fdb[sw].get(src);
      if (prev !== inP) {
        fdb[sw].set(src, inP);
        res.learned.push([sw, src, inP, prev ?? -1]);
      }
      let outs: number[];
      const known = dst >= 0 ? fdb[sw].get(dst) : undefined;
      if (known !== undefined) {
        outs = known === inP ? [] : [known];
        forwarded.add(sw);
      } else {
        outs = net.byS[sw].filter((p) => p !== inP);
        flooded.add(sw);
      }
      for (const o of outs) {
        if (!active[o]) continue;
        const port = net.ports[o];
        if (port.host >= 0) {
          res.delivered[port.host] += copies;
        } else {
          res.hops.push({ gen, link: port.link, from: o, copies });
          next.set(port.peer, (next.get(port.peer) ?? 0) + copies);
        }
      }
    }
    let total = 0;
    for (const c of next.values()) total += c;
    if (total === 0) break;
    res.inFlight.push(total);
    arrivals = next;
  }
  res.flooded = [...flooded].sort((a, b) => a - b);
  res.forwarded = [...forwarded].sort((a, b) => a - b);
  return res;
}
