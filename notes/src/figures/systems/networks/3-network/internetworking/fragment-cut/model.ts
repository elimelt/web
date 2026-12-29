// How a router cuts an IPv4 datagram to a link's MTU. No DOM here.

export const HEADER = 20;

/** A packet, by the stretch of the original payload it carries. */
export interface Packet { start: number; size: number; more: boolean }

export function cut(p: Packet, mtu: number): Packet[] {
  if (HEADER + p.size <= mtu) return [p];
  const step = Math.floor((mtu - HEADER) / 8) * 8;
  const out: Packet[] = [];
  for (let at = 0; at < p.size; at += step) {
    const size = Math.min(step, p.size - at);
    out.push({ start: p.start + at, size, more: p.more || at + size < p.size });
  }
  return out;
}

/** The packets on each link, for a datagram that crosses links of these MTUs in turn. */
export function cross(total: number, mtus: number[]): Packet[][] {
  const out: Packet[][] = [];
  let now: Packet[] = [{ start: 0, size: total - HEADER, more: false }];
  for (const mtu of mtus) out.push((now = now.flatMap((p) => cut(p, mtu))));
  return out;
}

/** Whether these packets cover the payload from 0 to its end with nothing missing. */
export function whole(packets: Packet[]): boolean {
  let at = 0;
  for (const p of [...packets].sort((a, b) => a.start - b.start)) {
    if (p.start > at) return false;
    at = Math.max(at, p.start + p.size);
    if (!p.more) return true;
  }
  return false;
}
