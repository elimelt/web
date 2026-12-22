// An event model of a message crossing a chain of links. The source sends its
// packets back to back; each link transmits one packet at a time in arrival
// order. A store-and-forward node starts sending a packet on once its last bit
// has arrived. A cut-through node starts once the destination address has
// arrived, unless its output link is faster than its input, where the packet
// would run out of bits mid-transmission; such a node stores and forwards.

export const SPEED = 2e8; // signal speed in copper and fiber, m/s
export const CT_BYTES = 6; // Ethernet destination address: forwarding starts after it
export const HEADER_BYTES = 58; // TCP, IPv4 and Ethernet header and trailer per packet

export const RATES = [10e6, 100e6, 1e9, 10e9];
export const LENGTHS = [10, 100, 1e3, 1e4, 1e5, 1e6];
export const SIZES = [1500, 15e3, 150e3, 1e6];
export const MAX_LINKS = 6;
export const MAX_PACKETS = 1000;

export interface Link {
  /** bits per second */
  rate: number;
  /** meters */
  length: number;
}

export interface Path {
  links: Link[];
  /** Forwarding mode of each intermediate node (links.length - 1 entries). */
  cut: boolean[];
  /** Message payload in bytes. */
  bytes: number;
  /** Number of packets the message is split into. */
  packets: number;
  /** Header bytes added to every packet. */
  header: number;
  /** Bytes a cut-through node receives before it can forward. */
  ctBytes: number;
}

export interface Tx {
  packet: number;
  link: number;
  start: number;
  end: number;
}

export interface Result {
  /** Packet sizes in bits, header included. */
  sizes: number[];
  /** tx[i][p]: packet p on link i. */
  tx: Tx[][];
  /** Whether each intermediate node actually cut through. */
  cutActive: boolean[];
  latency: number;
  propagation: number;
  /** All bits through the slowest link. */
  bottleneck: number;
  /** The rest: per-hop store delays, cut-through header waits and pipeline fill. */
  store: number;
  slowest: number;
}

export const prop = (l: Link): number => l.length / SPEED;

/** Splits the payload into `packets` pieces as equal as whole bytes allow, then adds the header. */
export function packetSizes(path: Path): number[] {
  const k = Math.max(1, Math.min(path.packets, path.bytes));
  const base = Math.floor(path.bytes / k);
  const extra = path.bytes - base * k;
  return Array.from({ length: k }, (_, p) => 8 * (base + (p < extra ? 1 : 0) + path.header));
}

export function simulate(path: Path): Result {
  const sizes = packetSizes(path);
  const h = path.links.length;
  const tx: Tx[][] = [];
  const cutActive: boolean[] = [];
  for (let i = 0; i < h; i++) {
    const L = path.links[i];
    const row: Tx[] = [];
    let free = 0;
    const cut = i > 0 && path.cut[i - 1] && L.rate <= path.links[i - 1].rate;
    if (i > 0) cutActive.push(cut);
    for (let p = 0; p < sizes.length; p++) {
      let ready: number;
      if (i === 0) ready = 0;
      else {
        const up = tx[i - 1][p];
        const P = prop(path.links[i - 1]);
        ready = cut ? up.start + P + (8 * path.ctBytes) / path.links[i - 1].rate : up.end + P;
      }
      const start = Math.max(ready, free);
      const end = start + sizes[p] / L.rate;
      row.push({ packet: p, link: i, start, end });
      free = end;
    }
    tx.push(row);
  }
  const last = tx[h - 1][sizes.length - 1];
  const latency = last.end + prop(path.links[h - 1]);
  const propagation = path.links.reduce((s, l) => s + prop(l), 0);
  const slowest = Math.min(...path.links.map((l) => l.rate));
  const bits = sizes.reduce((a, b) => a + b, 0);
  const bottleneck = bits / slowest;
  return { sizes, tx, cutActive, latency, propagation, bottleneck, store: latency - propagation - bottleneck, slowest };
}

// ---- Edits.

export function addHop(path: Path): Path {
  if (path.links.length >= MAX_LINKS) return path;
  const last = path.links[path.links.length - 1];
  return { ...path, links: [...path.links, { ...last }], cut: [...path.cut, false] };
}

/** Removes switch i (between link i and link i+1) and the link after it. */
export function removeSwitch(path: Path, i: number): Path {
  if (i < 0 || i >= path.cut.length) return path;
  const links = path.links.filter((_, k) => k !== i + 1);
  const cut = path.cut.filter((_, k) => k !== i);
  return { ...path, links, cut };
}

export const DEFAULT_PATH: Path = {
  links: [
    { rate: 1e9, length: 100 },
    { rate: 100e6, length: 1e6 },
    { rate: 1e9, length: 1e3 },
  ],
  cut: [false, false],
  bytes: 1e6,
  packets: 8,
  header: HEADER_BYTES,
  ctBytes: CT_BYTES,
};

export function clonePath(p: Path): Path {
  return { ...p, links: p.links.map((l) => ({ ...l })), cut: [...p.cut] };
}
