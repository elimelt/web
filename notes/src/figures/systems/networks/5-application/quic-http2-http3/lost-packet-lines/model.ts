// Which packets a receiver can pass on while one packet is missing.
//
// Six responses of eight packets share a link. One packet is lost, and the
// picture is taken just before its second copy arrives. A packet that has
// arrived is held if an earlier packet of the same ordered line is missing.
// The protocols differ only in lineOf().

export const RESPONSES = 6;
export const EACH = 8;
export const TOTAL = RESPONSES * EACH;
export const NAMES = "ABCDEF";

/** Milliseconds: the round trip, and the time one 1,500-byte packet takes at 4.8 Mbit/s. */
export const RTT = 50;
export const TX = 2.5;

/**
 * Packets that arrive between the lost one and its second copy. The third
 * packet after the loss tells the sender (RFC 5681 §3.2, RFC 9002 §6.1.1); the
 * news and the new copy then take a round trip.
 */
export const BEHIND = 3 + RTT / TX;

export type Order = "mixed" | "turn";
export type Lines = "tcp" | "quic";
export type Fate = "used" | "held" | "lost" | "coming";

export interface Packet {
  /** Place on the wire. */
  i: number;
  response: number;
  /** Place within its response. */
  k: number;
}

/** The packets in the order the server sends them. */
export function wire(order: Order): Packet[] {
  return Array.from({ length: TOTAL }, (_, i) =>
    order === "mixed" ? { i, response: i % RESPONSES, k: Math.floor(i / RESPONSES) } : { i, response: Math.floor(i / EACH), k: i % EACH },
  );
}

export const name = (p: Packet): string => `${NAMES[p.response]}${p.k + 1}`;

/** The ordered line a packet stands in: TCP knows one, QUIC one for each response. */
export const lineOf = (lines: Lines, p: Packet): number => (lines === "tcp" ? 0 : p.response);

export function fates(lines: Lines, order: Order, lost: number): Fate[] {
  const packets = wire(order);
  const gap = packets[lost];
  return packets.map((p) => {
    if (p.i === lost) return "lost";
    if (p.i > lost + BEHIND) return "coming";
    return p.i > lost && lineOf(lines, p) === lineOf(lines, gap) ? "held" : "used";
  });
}

export interface Tally {
  arrived: number;
  held: number;
  /** Responses with at least one packet held. */
  waiting: number[];
}

export function tally(lines: Lines, order: Order, lost: number): Tally {
  const f = fates(lines, order, lost);
  const held = wire(order).filter((p) => f[p.i] === "held");
  return {
    arrived: f.filter((x) => x === "used" || x === "held").length,
    held: held.length,
    waiting: [...new Set(held.map((p) => p.response))].sort((a, b) => a - b),
  };
}
