// What Linux does with one UDP datagram, byte for byte (net/ipv4/udp.c,
// __udp4_lib_rcv, v6.18). Checked against the kernel in model.test.ts.

/** The 37 bytes ask.py sent, as captured, behind the two addresses of the IP header. */
const SENT = "c000020a c6336435 cb91003500255dd1 1a2b01000001000000000000076578616d706c6503636f6d0000010001";

export const SRC = 0, DST = 4, SPORT = 8, DPORT = 10, LEN = 12, SUM = 14, DATA = 16;

/** The packet as one run of bytes: source, destination, UDP header, data. */
export type Packet = number[];

export const fromHex = (hex: string): Packet => (hex.replace(/\s/g, "").match(/../g) ?? []).map((h) => parseInt(h, 16));
export const sent = (): Packet => fromHex(SENT);

export const word = (p: Packet, at: number): number => (p[at] << 8) | (p[at + 1] ?? 0);
export const put = (p: Packet, at: number, v: number): Packet => {
  const q = p.slice();
  q[at] = v >> 8;
  if (at + 1 < q.length) q[at + 1] = v & 255;
  return q;
};
export const address = (p: Packet, at: number): string => p.slice(at, at + 4).join(".");

/** The bytes Length says there are, or null if it can't be true. */
export function body(p: Packet): Packet | null {
  const n = word(p, LEN);
  return n < 8 || n > p.length - SPORT ? null : p.slice(SPORT, SPORT + n);
}

/** Ones' complement sum of what the check covers. */
function total(p: Packet): number {
  const covered = [...p.slice(SRC, SPORT), 0, 17, p[LEN], p[LEN + 1], ...(body(p) ?? p.slice(SPORT))];
  let sum = 0;
  for (let i = 0; i < covered.length; i += 2) sum += (covered[i] << 8) | (covered[i + 1] ?? 0);
  while (sum > 0xffff) sum = (sum & 0xffff) + (sum >> 16);
  return sum;
}

/** The checksum a sender fills in. Zero would mean "none", so ffff stands for it. */
export const checksum = (p: Packet): number => (~total(put(p, SUM, 0)) & 0xffff) || 0xffff;
export const fill = (p: Packet): Packet => put(p, SUM, checksum(p));

export const HOST = "198.51.100.53";
export const SOCKETS = [
  { name: "the name server", port: 53, peer: null },
  { name: "its own question to another server", port: 41873, peer: { addr: "203.0.113.9", port: 53 } },
] as const;

export interface Outcome {
  /** Why it ended where it did. */
  why: "delivered" | "elsewhere" | "source" | "length" | "checksum" | "nobody";
  /** Index in SOCKETS. */
  to: number | null;
  /** What the program reads. */
  data: Packet;
  /** An ICMP "port unreachable" goes to the source address. */
  icmp: boolean;
  /** The checksum field was zero, so nothing was checked. */
  unchecked: boolean;
}

/** Addresses no packet can come from: loopback, multicast, 0.0.0.0, broadcast, the host itself. */
const impossible = (a: string): boolean => {
  const first = Number(a.split(".")[0]);
  return first === 127 || (first >= 224 && first < 240) || a === "0.0.0.0" || a === "255.255.255.255" || a === HOST;
};

export function receive(p: Packet): Outcome {
  const unchecked = word(p, SUM) === 0;
  const end = (why: Outcome["why"], more: Partial<Outcome> = {}): Outcome => ({ why, to: null, data: [], icmp: false, unchecked, ...more });
  if (address(p, DST) !== HOST) return end("elsewhere");
  if (impossible(address(p, SRC))) return end("source");
  const b = body(p);
  if (!b) return end("length");
  if (!unchecked && total(p) !== 0xffff) return end("checksum");
  const to = SOCKETS.findIndex((s) => s.port === word(p, DPORT) && (!s.peer || (s.peer.addr === address(p, SRC) && s.peer.port === word(p, SPORT))));
  return to < 0 ? end("nobody", { icmp: true }) : end("delivered", { to, data: b.slice(8) });
}

/** The name a DNS question asks for, or null if the bytes don't hold one. */
export function question(data: Packet): string | null {
  const parts: string[] = [];
  let at = 12;
  while (data[at]) {
    const n = data[at];
    if (n > 63 || at + 1 + n >= data.length) return null;
    const part = data.slice(at + 1, at + 1 + n);
    if (part.some((c) => c < 33 || c > 126)) return null;
    parts.push(String.fromCharCode(...part));
    at += n + 1;
  }
  return parts.length && data.length >= at + 5 ? parts.join(".") : null;
}

/** "sender" fills the checksum in after every edit, "wire" leaves it. */
export type Hand = "sender" | "wire";
export interface State { hand: Hand; packet: Packet }

const name = (p: Packet): Packet => put(p, DATA + 14, 0x7862); // example -> exbmple
const STATES: Record<string, () => State> = {
  sent: () => ({ hand: "sender", packet: sent() }),
  port: () => ({ hand: "sender", packet: fill(put(sent(), DPORT, 54)) }),
  damage: () => ({ hand: "wire", packet: put(sent(), DPORT, 54) }),
  moved: () => ({ hand: "wire", packet: put(sent(), SRC + 2, 0x020b) }),
  blank: () => ({ hand: "wire", packet: put(name(sent()), SUM, 0) }),
  forged: () => ({ hand: "sender", packet: fill(put(put(sent(), SRC, 0xcb00), SRC + 2, 0x7142)) }),
  taken: () => ({ hand: "sender", packet: fill(put(sent(), DPORT, 41873)) }),
};
export const state = (which: string): State => (STATES[which] ?? STATES.sent)();

export const edit = (s: State, at: number, v: number): State => {
  const packet = put(s.packet, at, v);
  return { ...s, packet: s.hand === "sender" ? fill(packet) : packet };
};
export const take = (s: State, hand: Hand): State => ({ hand, packet: hand === "sender" ? fill(s.packet) : s.packet });
