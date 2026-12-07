// Decoding and inference for the traceroute replay, free of the DOM. The
// packets are real captures (content/.../ICMP-experiments/figure.json): IPv4
// packets in hex as they crossed h1's interface. Everything shown is computed
// from those bytes here: header fields, checksums, which probe an ICMP reply
// quotes, the traceroute table and the path MTU estimate.

import capture from "../../../../../../content/systems/networks/3-network/ICMP-experiments/figure.json";

export interface Packet {
  t_us: number;
  out: boolean;
  len: number;
  hex: string;
}

/** Identifies a probe: UDP (IP id, ports) or ICMP Echo (id, sequence). */
export type Key = (string | number)[];

export interface Quoted {
  src: string;
  dst: string;
  ttl: number;
  len: number;
  proto: number;
  id: number;
  bytes: number;
}

export interface Decoded {
  src: string;
  dst: string;
  ttl: number;
  len: number;
  df: boolean;
  proto: number;
  id: number;
  ip_ok: boolean;
  key: Key;
  // replies only
  type?: number;
  code?: number;
  icmp_ok?: boolean;
  icmp_len?: number;
  mtu?: number | null;
  quoted?: Quoted;
  // probes only (not compared with the reference)
  sport?: number;
  dport?: number;
}

export interface Step {
  probe: number;
  reply: number | null;
  rtt_us: number | null;
}

export interface Replay {
  packets: Packet[];
  decoded: Decoded[];
  steps: Step[];
  /** [ttl, [[address, rtt_us] | null per probe]] in TTL order */
  hops: [number, ([string, number] | null)[]][];
  reached: boolean;
  /** path MTU estimate after each step */
  pmtu: number[];
}

export type Preset = "udp" | "icmp" | "pmtud";
export const PRESETS: Preset[] = ["udp", "icmp", "pmtud"];
export const DATA = capture as unknown as Record<Preset, Packet[]>;

export function bytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const addr = (b: Uint8Array, i: number) => `${b[i]}.${b[i + 1]}.${b[i + 2]}.${b[i + 3]}`;

/** RFC 1071: the ones'-complement sum of a block that carries its own checksum is 0xFFFF. */
export function checksumOk(b: Uint8Array): boolean {
  let s = 0;
  for (let i = 0; i < b.length; i += 2) s += (b[i] << 8) | (i + 1 < b.length ? b[i + 1] : 0);
  while (s > 0xffff) s = (s & 0xffff) + (s >>> 16);
  return s === 0xffff;
}

interface IpHeader {
  ihl: number;
  len: number;
  id: number;
  df: boolean;
  ttl: number;
  proto: number;
  src: string;
  dst: string;
}

export function ipHeader(b: Uint8Array): IpHeader {
  return {
    ihl: (b[0] & 15) * 4,
    len: u16(b, 2),
    id: u16(b, 4),
    df: (b[6] & 0x40) !== 0,
    ttl: b[8],
    proto: b[9],
    src: addr(b, 12),
    dst: addr(b, 16),
  };
}

function key(h: IpHeader, rest: Uint8Array): Key {
  if (h.proto === 17) return ["udp", h.id, u16(rest, 0), u16(rest, 2)];
  return ["icmp", u16(rest, 4), u16(rest, 6)];
}

export function decode(p: Packet): Decoded {
  const b = bytes(p.hex);
  const h = ipHeader(b);
  const rest = b.subarray(h.ihl);
  const d: Decoded = {
    src: h.src,
    dst: h.dst,
    ttl: h.ttl,
    len: h.len,
    df: h.df,
    proto: h.proto,
    id: h.id,
    ip_ok: checksumOk(b.subarray(0, h.ihl)),
    key: [],
  };
  if (p.out) {
    d.key = key(h, rest);
    if (h.proto === 17) {
      d.sport = u16(rest, 0);
      d.dport = u16(rest, 2);
    }
    return d;
  }
  d.type = rest[0];
  d.code = rest[1];
  d.icmp_ok = checksumOk(rest);
  d.icmp_len = rest.length;
  if (d.type === 0) {
    d.key = key(h, rest);
    return d;
  }
  const q = rest.subarray(8);
  const qh = ipHeader(q);
  d.mtu = d.type === 3 && d.code === 4 ? u16(rest, 6) : null;
  d.quoted = { src: qh.src, dst: qh.dst, ttl: qh.ttl, len: qh.len, proto: qh.proto, id: qh.id, bytes: q.length };
  d.key = key(qh, q.subarray(qh.ihl));
  return d;
}

const sameKey = (a: Key, b: Key) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Pair every probe with the reply that quotes it (or answers it), then infer the path. */
export function replay(packets: Packet[]): Replay {
  const decoded = packets.map(decode);
  const steps: Step[] = [];
  packets.forEach((p, i) => {
    if (!p.out) return;
    const r = packets.findIndex((q, j) => !q.out && sameKey(decoded[j].key, decoded[i].key));
    steps.push({ probe: i, reply: r < 0 ? null : r, rtt_us: r < 0 ? null : Math.round((packets[r].t_us - p.t_us) * 10) / 10 });
  });
  const byTtl = new Map<number, ([string, number] | null)[]>();
  let reached = false;
  let mtu = 1500;
  const pmtu: number[] = [];
  for (const s of steps) {
    const pr = decoded[s.probe];
    const rp = s.reply === null ? null : decoded[s.reply];
    if (!byTtl.has(pr.ttl)) byTtl.set(pr.ttl, []);
    byTtl.get(pr.ttl)!.push(rp ? [rp.src, s.rtt_us as number] : null);
    if (rp && (rp.type === 0 || (rp.type === 3 && rp.code === 3)) && rp.src === pr.dst) reached = true;
    if (rp && rp.type === 3 && rp.code === 4 && rp.mtu) mtu = Math.min(mtu, rp.mtu);
    pmtu.push(mtu);
  }
  const hops = [...byTtl.keys()].sort((a, b) => a - b).map((t) => [t, byTtl.get(t)!] as [number, ([string, number] | null)[]]);
  return { packets, decoded, steps, hops, reached, pmtu };
}

export const TYPE_NAMES: Record<string, string> = {
  "0/0": "Echo Reply",
  "3/3": "Destination Unreachable: port unreachable",
  "3/4": "Destination Unreachable: fragmentation needed and DF set",
  "11/0": "Time Exceeded: TTL exceeded in transit",
};

export function typeName(type: number, code: number): string {
  return TYPE_NAMES[`${type}/${code}`] ?? `type ${type}, code ${code}`;
}

/** The byte layout of a reply, read from its bytes, for the strip under the decode. */
export function layout(p: Packet): [string, number][] {
  const b = bytes(p.hex);
  const h = ipHeader(b);
  const icmp = b.length - h.ihl;
  if (b[h.ihl] === 0) return [["IP header", h.ihl], ["ICMP header", 8], ["Echo data", icmp - 8]];
  const q = b.subarray(h.ihl + 8);
  const qh = ipHeader(q);
  return [
    ["IP header", h.ihl],
    ["ICMP header", 8],
    ["quoted IP header", qh.ihl],
    [qh.proto === 17 ? "quoted UDP header" : "quoted ICMP header", 8],
    ["quoted data", q.length - qh.ihl - 8],
  ];
}
