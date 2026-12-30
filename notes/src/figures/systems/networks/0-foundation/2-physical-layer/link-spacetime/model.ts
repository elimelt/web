// A message crossing a chain of links on an otherwise idle path. Each link
// sends one packet at a time, in order. A storing switch sends a packet on
// once it holds all of it. A cut-through switch starts once it has read the
// header, unless its next link is faster than the one the packet comes in on:
// it would run out of bits, so it stores the packet as well.

export const SPEED = 2e8; // m/s, light in fibre
export const HEADER = 78; // bytes per packet: Ethernet with preamble and gap 38, IPv4 20, TCP 20
export const READ = 54; // bytes a cut-through switch reads before it sends

export interface Link {
  /** bits per second */
  rate: number;
  /** metres */
  length: number;
}

export interface Path {
  links: Link[];
  /** For each switch, whether it cuts through. */
  cut: boolean[];
  /** The message, in bytes. */
  bytes: number;
  packets: number;
  /** Bytes added to each packet. */
  header: number;
}

/** One stretch of the last bit's journey over one link. */
export interface Leg {
  /** When it is ready to leave this end of the link. */
  ready: number;
  /** When it leaves, the bits ahead of it all being on the link. */
  leaves: number;
  /** When it reaches the other end. */
  lands: number;
}

export interface Run {
  /** Bits in each packet, header included. */
  sizes: number[];
  /** tx[i][p]: when packet p starts and stops going onto link i. */
  tx: [start: number, end: number][][];
  /** Which switches really cut through. */
  cuts: boolean[];
  legs: Leg[];
  latency: number;
  moving: number;
  waiting: number;
}

export const flight = (l: Link): number => l.length / SPEED;

export function sizes(path: Path): number[] {
  const each = Math.floor(path.bytes / path.packets);
  const extra = path.bytes - each * path.packets;
  return Array.from({ length: path.packets }, (_, p) => 8 * (each + (p < extra ? 1 : 0) + path.header));
}

export function run(path: Path): Run {
  const bits = sizes(path);
  const tx: Run["tx"] = [];
  const cuts: boolean[] = [];
  const legs: Leg[] = [];
  path.links.forEach((link, i) => {
    const before = path.links[i - 1];
    const cut = i > 0 && path.cut[i - 1] && link.rate <= before.rate;
    if (i) cuts.push(cut);
    let free = 0;
    tx.push(
      bits.map((b, p) => {
        let ready = 0;
        if (i) {
          const [start, end] = tx[i - 1][p];
          ready = (cut ? start + Math.min(b, 8 * READ) / before.rate : end) + flight(before);
        }
        const start = Math.max(ready, free);
        free = start + b / link.rate;
        return [start, free];
      }),
    );
    legs.push({ ready: i ? legs[i - 1].lands : 0, leaves: free, lands: free + flight(link) });
  });
  const latency = legs.at(-1)!.lands;
  const moving = path.links.reduce((s, l) => s + flight(l), 0);
  return { sizes: bits, tx, cuts, legs, latency, moving, waiting: legs.reduce((s, l) => s + l.leaves - l.ready, 0) };
}

/** The stretch of link 0 that holds the message at time t, in metres from the sender. */
export function onWire(path: Path, t: number): [tail: number, head: number] {
  const { rate, length } = path.links[0];
  const send = (8 * path.bytes) / rate;
  const at = (s: number) => Math.min(length, Math.max(0, s * SPEED));
  return [at(t - send), at(t)];
}

/** How many equal packets arrive soonest over n switches and equal links: sqrt(n L / H). */
export const bestCount = (switches: number, bytes: number, header: number): number => Math.max(1, Math.sqrt((switches * bytes) / header));

/** Round-trip time of an echo that is as long as the packet it answers. */
export const ping = (links: Link[], bytes: number): number => links.reduce((s, l) => s + 2 * ((8 * bytes) / l.rate + flight(l)), 0);
