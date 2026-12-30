// The receive side of GRO for TCP over IPv4, as Linux 6.18 does it:
// net/core/gro.c, net/ipv4/af_inet.c, net/ipv4/tcp_offload.c, include/net/gro.h.
// Checked against a running kernel in model.test.ts.

export interface Packet {
  flow: number;
  /** First byte and number of bytes. */
  seq: number;
  len: number;
  /** TCP flags other than ACK, as in the header. */
  flags: number;
  ack: number;
  /** IP identification, time to live, and the TCP timestamp. */
  id: number;
  ttl: number;
  ts: number;
}

export const FIN = 1, SYN = 2, RST = 4, PSH = 8, URG = 32, ECE = 64, CWR = 128;

export type Why =
  | "push" | "short" | "flag" | "empty" // the last packet of the buffer ends it
  | "header" | "id" | "bigger" | "gap" | "full" | "next" // the packet `by` doesn't fit behind it
  | "crowded" // packet `by` began a ninth buffer
  | "poll"; // the poll was over

export interface Buffer {
  packets: number[];
  why: Why;
  by?: number;
}

export const POLL_ENDS = null;
export const MAX_HELD = 8;
/** An IPv4 packet has a 16-bit length, headers included. */
export const MAX_LENGTH = 65535;
/** IP header, TCP header and the timestamp option. */
export const HEADERS = 52;

interface Held {
  packets: number[];
  first: Packet;
  len: number;
  fixedId: boolean;
}

/** Why `packet` can't be put behind what `held` holds, or nothing if it can. */
function refusal(held: Held, packet: Packet): Why | undefined {
  const { first } = held;
  const steps = (packet.id - first.id) & 0xffff;
  if (held.packets.length === 1 && steps === 0) held.fixedId = true;
  if (packet.len === 0) return "empty";
  const other = packet.flags | first.flags;
  if (other & CWR || (packet.flags ^ first.flags) & ~(FIN | PSH)) return "header";
  if (packet.ack !== first.ack || packet.ttl !== first.ttl || packet.ts !== first.ts) return "header";
  if (packet.seq !== (first.seq + held.len) >>> 0) return "gap";
  if (steps !== (held.fixedId ? 0 : held.packets.length)) return "id";
  if (packet.len > first.len) return "bigger";
  if (HEADERS + held.len + packet.len > MAX_LENGTH) return "full";
}

/** The buffers one NAPI instance passes up for these packets, in that order. */
export function receive(arrivals: (Packet | typeof POLL_ENDS)[]): Buffer[] {
  const up: Buffer[] = [];
  let held: Held[] = []; // oldest first
  const close = (h: Held, why: Why, by?: number) => {
    held = held.filter((x) => x !== h);
    up.push(by === undefined ? { packets: h.packets, why } : { packets: h.packets, why, by });
  };
  const endPoll = () => {
    for (const h of held) close(h, "poll");
  };

  let i = -1;
  for (const packet of arrivals) {
    if (packet === POLL_ENDS) {
      endPoll();
      continue;
    }
    i++;
    const mine = held.find((h) => h.first.flow === packet.flow);
    const no = mine && refusal(mine, packet);
    const flag = packet.flags & (URG | PSH | RST | SYN | FIN);
    const ends: Why | undefined = flag ? (flag === PSH ? "push" : "flag") : packet.len === 0 ? "empty" : undefined;
    if (mine && !no) {
      mine.packets.push(i);
      mine.len += packet.len;
      if (ends) close(mine, ends);
      else if (packet.len < mine.first.len) close(mine, "short");
      continue;
    }
    if (mine) close(mine, no!, i);
    if (ends) {
      up.push({ packets: [i], why: ends });
      continue;
    }
    if (held.length === MAX_HELD) close(held[0], "crowded", i);
    held.push({ packets: [i], first: packet, len: packet.len, fixedId: false });
  }
  endPoll();
  return up;
}
