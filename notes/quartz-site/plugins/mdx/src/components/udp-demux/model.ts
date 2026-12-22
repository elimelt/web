// Linux's IPv4 UDP socket lookup, free of the DOM. A transcription of
// net/ipv4/udp.c and net/core/sock_reuseport.c as of Linux 6.18:
// udp_lib_get_port and udp_lib_lport_inuse decide whether a bind succeeds,
// udp_reuseport_add_sock forms SO_REUSEPORT groups, __ip4_datagram_connect and
// udp_lib_rehash move a connected wildcard socket to its route's source
// address, and __udp4_lib_lookup picks the receiving socket: an exact
// four-tuple match among connected sockets (udp4_lib_lookup4), else the best
// compute_score among sockets bound to the destination address, else among
// sockets bound to 0.0.0.0. Within a reuseport group a hash of the four-tuple
// picks the member. The kernel keys that hash with a secret chosen at boot, so
// the member a given flow reaches differs from machine to machine; here a
// fixed hash stands in for it.
//
// Sockets are processed in table order, each one created, given its option,
// bound and then connected, as a program would. One CPU receives everything,
// so compute_score's point for "last datagram arrived on this CPU" goes to a
// connected socket once it has received anything.

export const WILDCARD = "0.0.0.0";

export type Opt = "none" | "reuseaddr" | "reuseport";
export const OPTS: Opt[] = ["none", "reuseaddr", "reuseport"];

export interface Endpoint {
  addr: string;
  port: number;
}

/** A row of the socket table: what the program asks for. */
export interface Row {
  addr: string;
  port: number;
  opt: Opt;
  /** Index into world.peers, or null for an unconnected socket. */
  peer: number | null;
}

export interface World {
  /** The host's own addresses, wildcard first. */
  hosts: string[];
  ports: number[];
  /** Peers a socket can connect to. */
  peers: Endpoint[];
  /** Senders of datagrams: the peers, then others. */
  senders: Endpoint[];
  /** The source address the routing table picks for a peer, which connect gives a wildcard socket. */
  route: (peer: number) => string;
}

/** The kernel's view of one socket after bind and connect. */
export interface Sock {
  row: number;
  bound: boolean;
  /** "ok" or the errno bind returned. */
  bind: "ok" | "EADDRINUSE";
  rcv: string;
  port: number;
  reuse: boolean;
  reuseport: boolean;
  daddr: string | null;
  dport: number | null;
  established: boolean;
  /** Index into Table.groups, or null. */
  group: number | null;
  /** The socket's last datagram arrived on this CPU (connected sockets only). */
  cpu: boolean;
  /** Order of connect, for the four-tuple hash chain (newest first). */
  connectedAt: number;
}

export interface Group {
  socks: number[];
  hasConns: boolean;
}

export interface Table {
  socks: Sock[];
  groups: Group[];
  /** Per port, the primary hash chain, newest first. */
  primary: Map<number, number[]>;
  /** Per "addr:port", the secondary hash chain, newest first. */
  secondary: Map<string, number[]>;
}

const key2 = (addr: string, port: number) => `${addr}:${port}`;

function chain<K>(map: Map<K, number[]>, k: K): number[] {
  let c = map.get(k);
  if (!c) map.set(k, (c = []));
  return c;
}

/** inet_rcv_saddr_equal for two IPv4 sockets; with matchWildcard, 0.0.0.0 equals everything. */
function saddrEqual(a: string, b: string, matchWildcard: boolean): boolean {
  if (a === b) return true;
  return matchWildcard && (a === WILDCARD || b === WILDCARD);
}

/**
 * udp_lib_lport_inuse: does an existing socket keep this one from binding? Two
 * sockets conflict on the same port when their addresses are equal or either
 * is 0.0.0.0, unless both set SO_REUSEADDR, or both set SO_REUSEPORT (same
 * owner). The running 6.18 kernel refuses the bind if any conflicting socket
 * is not such a pair, whatever the order of the hash chain.
 */
function inUse(t: Table, s: Sock): boolean {
  return chain(t.primary, s.port).some((j) => {
    const o = t.socks[j];
    return (!o.reuse || !s.reuse) && saddrEqual(s.rcv, o.rcv, true) && !(o.reuseport && s.reuseport);
  });
}

function detach(t: Table, s: Sock): void {
  if (s.group === null) return;
  const g = t.groups[s.group];
  const i = g.socks.indexOf(s.row);
  g.socks[i] = g.socks[g.socks.length - 1];
  g.socks.pop();
  s.group = null;
}

/** Binds and connects the rows in order, as a program would. */
export function build(rows: Row[], world: World): Table {
  const t: Table = { socks: [], groups: [], primary: new Map(), secondary: new Map() };
  let connects = 0;
  rows.forEach((r, i) => {
    const s: Sock = {
      row: i,
      bound: false,
      bind: "ok",
      rcv: r.addr,
      port: r.port,
      reuse: r.opt === "reuseaddr",
      reuseport: r.opt === "reuseport",
      daddr: null,
      dport: null,
      established: false,
      group: null,
      cpu: false,
      connectedAt: 0,
    };
    t.socks.push(s);
    if (inUse(t, s)) {
      s.bind = "EADDRINUSE";
      return;
    }
    if (s.reuseport) {
      // udp_reuseport_add_sock: join the group of the first socket on the
      // primary chain with the same port and exactly the same address.
      const mate = chain(t.primary, s.port)
        .map((j) => t.socks[j])
        .find((o) => o.reuseport && o.rcv === s.rcv);
      if (mate) {
        if (mate.group === null) {
          mate.group = t.groups.length;
          t.groups.push({ socks: [mate.row], hasConns: false });
        }
        s.group = mate.group;
        t.groups[mate.group].socks.push(i);
      } else {
        s.group = t.groups.length;
        t.groups.push({ socks: [i], hasConns: false });
      }
    }
    s.bound = true;
    chain(t.primary, s.port).unshift(i);
    chain(t.secondary, key2(s.rcv, s.port)).unshift(i);
    if (r.peer !== null) {
      const peer = world.peers[r.peer];
      s.daddr = peer.addr;
      s.dport = peer.port;
      if (s.rcv === WILDCARD) {
        // __ip4_datagram_connect fills in the route's source address and
        // rehashes; udp_lib_rehash detaches a reuseport member from its group.
        const old = chain(t.secondary, key2(s.rcv, s.port));
        old.splice(old.indexOf(i), 1);
        s.rcv = world.route(r.peer);
        detach(t, s);
        chain(t.secondary, key2(s.rcv, s.port)).unshift(i);
      }
      if (s.group !== null) t.groups[s.group].hasConns = true;
      // udp_connect then calls udp4_hash4, which puts the socket on the
      // four-tuple chain and detaches it from its reuseport group.
      detach(t, s);
      s.established = true;
      s.connectedAt = ++connects;
    }
  });
  return t;
}

export interface Gram {
  src: Endpoint;
  dst: string;
  port: number;
}

/** compute_score's terms for one socket, or the reason it scores −1. */
export interface Score {
  total: number;
  /** Why it scored −1. */
  miss: "port" | "addr" | "peer-addr" | "peer-port" | null;
  terms: { label: string; points: number }[];
}

export function computeScore(s: Sock, g: Gram, daddr: string): Score {
  const no = (miss: Score["miss"]): Score => ({ total: -1, miss, terms: [] });
  if (s.port !== g.port) return no("port");
  if (s.rcv !== daddr) return no("addr");
  const terms = [{ label: "an IPv4 socket", points: 2 }];
  if (s.daddr !== null) {
    if (s.daddr !== g.src.addr) return no("peer-addr");
    terms.push({ label: "the peer address", points: 4 });
  }
  if (s.dport !== null) {
    if (s.dport !== g.src.port) return no("peer-port");
    terms.push({ label: "the peer port", points: 4 });
  }
  if (s.cpu) terms.push({ label: "the CPU of its last datagram", points: 1 });
  return { total: terms.reduce((a, b) => a + b.points, 0), miss: null, terms };
}

/**
 * A stand-in for udp_ehashfn: the kernel's jhash of the four-tuple keyed with
 * a boot-time secret. Any fixed 32-bit hash gives the same behaviour up to
 * which member a flow lands on.
 */
export function flowHash(laddr: string, lport: number, faddr: string, fport: number): number {
  let h = 0x811c9dc5;
  for (const c of `${laddr}|${lport}|${faddr}|${fport}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

/** reciprocal_scale: a 32-bit hash mapped onto 0..n−1. */
export const reciprocalScale = (hash: number, n: number) => Math.floor((hash * n) / 2 ** 32);

/** reuseport_select_sock_by_hash: the member at the hash, skipping connected ones. */
function selectByHash(t: Table, s: Sock, hash: number): number | null {
  if (s.group === null) return null;
  const socks = t.groups[s.group].socks;
  const n = socks.length;
  if (!n) return null;
  let i = reciprocalScale(hash, n);
  const j = i;
  do {
    if (!t.socks[socks[i]].established) return socks[i];
    i = (i + 1) % n;
  } while (i !== j);
  return null;
}

export type How = "four-tuple" | "score" | "reuseport" | "none";

export interface Delivery {
  /** Row index of the receiving socket, or null: ICMP port unreachable. */
  to: number | null;
  how: How;
  /** The chain that decided: the destination address, or 0.0.0.0. */
  phase: "specific" | "wildcard" | null;
  /** For a reuseport pick, the members that could have been picked. */
  candidates: number[];
  /** Each socket's score in the phase that decided (or the last phase tried). */
  scores: Map<number, Score>;
}

/** udp4_lib_lookup2 over one secondary chain. */
function lookup2(t: Table, g: Gram, daddr: string, scores: Map<number, Score>) {
  let result: number | null = null;
  let badness = 0;
  let via: How = "score";
  let candidates: number[] = [];
  for (const i of chain(t.secondary, key2(daddr, g.port))) {
    const sk = t.socks[i];
    let rescore = false;
    for (;;) {
      const target = rescore ? t.socks[result!] : sk;
      const sc = computeScore(target, g, daddr);
      if (!rescore) scores.set(i, sc);
      if (sc.total > badness) {
        badness = sc.total;
        if (rescore) break;
        if (sk.established) {
          result = i;
          via = "score";
          break;
        }
        const r = sk.reuseport ? selectByHash(t, sk, flowHash(daddr, g.port, g.src.addr, g.src.port)) : null;
        if (r === null) {
          result = i;
          via = "score";
          break;
        }
        const group = t.groups[sk.group!];
        candidates = group.socks.filter((j) => !t.socks[j].established);
        if (!group.hasConns) return { result: r, via: "reuseport" as How, candidates };
        result = r;
        via = "reuseport";
        rescore = true;
        continue;
      }
      break;
    }
  }
  return { result, via, candidates: via === "reuseport" ? candidates : [] };
}

/** __udp4_lib_lookup, then the receive side's update of the CPU hint. */
export function deliver(t: Table, g: Gram): Delivery {
  // udp4_lib_lookup4: connected sockets, by exact four-tuple, newest first.
  const exact = t.socks
    .filter((s) => s.established && s.port === g.port && s.rcv === g.dst && s.daddr === g.src.addr && s.dport === g.src.port)
    .sort((a, b) => b.connectedAt - a.connectedAt);
  let out: Delivery;
  if (exact.length) {
    const scores = new Map<number, Score>();
    for (const i of chain(t.secondary, key2(g.dst, g.port))) scores.set(i, computeScore(t.socks[i], g, g.dst));
    out = { to: exact[0].row, how: "four-tuple", phase: "specific", candidates: [], scores };
  } else {
    let scores = new Map<number, Score>();
    let r = lookup2(t, g, g.dst, scores);
    let phase: Delivery["phase"] = "specific";
    if (r.result === null) {
      const wild = new Map<number, Score>();
      r = lookup2(t, g, WILDCARD, wild);
      if (r.result !== null || wild.size) {
        scores = new Map([...scores, ...wild]);
        phase = "wildcard";
      }
    }
    out =
      r.result === null
        ? { to: null, how: "none", phase: null, candidates: [], scores }
        : { to: r.result, how: r.via, phase, candidates: r.candidates, scores };
  }
  if (out.to !== null && t.socks[out.to].daddr !== null) t.socks[out.to].cpu = true;
  return out;
}

/** Delivers a sequence of datagrams to a freshly built table. */
export function run(rows: Row[], grams: Gram[], world: World): { table: Table; deliveries: Delivery[] } {
  const table = build(rows, world);
  return { table, deliveries: grams.map((g) => deliver(table, g)) };
}

// ---- The figure's world and its opening table.

export const H1 = "192.0.2.10";
export const H2 = "198.51.100.10";

export const WORLD: World = {
  hosts: [WILDCARD, H1, H2],
  ports: [53, 5353],
  peers: [
    { addr: "192.0.2.21", port: 40001 },
    { addr: "198.51.100.40", port: 40002 },
    { addr: "192.0.2.21", port: 40002 },
  ],
  senders: [
    { addr: "192.0.2.21", port: 40001 },
    { addr: "198.51.100.40", port: 40002 },
    { addr: "192.0.2.21", port: 40002 },
    { addr: "203.0.113.7", port: 40005 },
  ],
  // 192.0.2.0/24 is on H1's interface and 198.51.100.0/24 on H2's.
  route: (peer) => (WORLD.peers[peer].addr.startsWith("198.51.100.") ? H2 : H1),
};

export interface Preset {
  rows: Row[];
  grams: { src: number; dst: string; port: number }[];
}

export const PRESET: Preset = {
  rows: [
    { addr: WILDCARD, port: 53, opt: "reuseaddr", peer: null },
    { addr: H1, port: 53, opt: "reuseaddr", peer: null },
    { addr: WILDCARD, port: 53, opt: "reuseaddr", peer: 0 },
    { addr: WILDCARD, port: 5353, opt: "reuseport", peer: null },
    { addr: WILDCARD, port: 5353, opt: "reuseport", peer: null },
  ],
  grams: [
    { src: 0, dst: H1, port: 53 },
    { src: 2, dst: H1, port: 53 },
    { src: 1, dst: H2, port: 53 },
    { src: 3, dst: H1, port: 5353 },
    { src: 1, dst: H2, port: 5353 },
    { src: 0, dst: H1, port: 9 },
  ],
};

export const toGram = (world: World, g: { src: number; dst: string; port: number }): Gram => ({
  src: world.senders[g.src],
  dst: g.dst,
  port: g.port,
});
