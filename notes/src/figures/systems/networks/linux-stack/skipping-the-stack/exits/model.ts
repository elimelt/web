// Where 100 packets go when the receive path ends early at one place. The
// stages run in the kernel's order (net/core/dev.c, net/ipv4/ip_input.c,
// net/ipv4/udp.c at v6.18), and the tests hold every count against the
// recorded runs in skipping-the-stack-experiments/seen.jsonl.

export type Exit = "xdp_drop" | "xsk" | "tc_drop" | "raw_drop" | "input_drop" | "sock_full" | "recv" | "recvmmsg" | "recv_gro";
export type Packets = "plain" | "fragments" | "badsum";
export type Station = "card" | "tap" | "ip" | "whole" | "udp" | "queue";

export const EXITS: Exit[] = ["xdp_drop", "xsk", "tc_drop", "raw_drop", "input_drop", "sock_full", "recv", "recvmmsg", "recv_gro"];
export const PACKETS: Packets[] = ["plain", "fragments", "badsum"];
export const N = 100;

/** The kernel glues at most this many datagrams (UDP_GRO_CNT_MAX), and none that are fragments or fail their checksum. */
const GLUE = 64;
export const glues = (exit: Exit, packets: Packets): boolean => exit === "recv_gro" && packets === "plain";

export interface Walk {
  /** How many got as far as each station: frames up to "ip", whole datagrams after it, and glued buffers from "tap" on for "recv_gro". */
  at: Record<Station, number>;
  /** How many left at the chosen exit. */
  left: number;
  /** Halves in the reassembly queue whose first half never came. */
  waiting: number;
  /** Thrown out by the checksum. */
  damaged: number;
}

export function walk(exit: Exit, packets: Packets): Walk {
  const at: Record<Station, number> = { card: 0, tap: 0, ip: 0, whole: 0, udp: 0, queue: 0 };
  let left = 0;
  let damaged = 0;
  const halves = new Map<number, number>();
  // Before the pieces are joined, only the first one shows a port.
  const caught = (here: Exit, port: boolean): boolean => {
    if (exit !== here || !port) return false;
    left++;
    return true;
  };
  if (glues(exit, packets)) {
    const n = Math.ceil(N / GLUE);
    return { at: { card: N, tap: n, ip: n, whole: n, udp: n, queue: n }, left: N, waiting: 0, damaged: 0 };
  }
  for (let id = 0; id < N; id++) {
    for (const first of packets === "fragments" ? [true, false] : [true]) {
      at.card++;
      if (caught("xdp_drop", first) || caught("xsk", first)) continue;
      at.tap++;
      if (caught("tc_drop", first)) continue;
      at.ip++;
      if (caught("raw_drop", first)) continue;
      if (packets === "fragments") {
        halves.set(id, (halves.get(id) ?? 0) + 1);
        if (halves.get(id)! < 2) continue;
        halves.delete(id);
      }
      at.whole++;
      if (caught("input_drop", true)) continue;
      at.udp++;
      if (packets === "badsum") {
        damaged++;
        continue;
      }
      if (caught("sock_full", true)) continue;
      at.queue++;
      left++;
    }
  }
  return { at, left, waiting: halves.size, damaged };
}

export const reads = (exit: Exit): boolean => exit === "xsk" || exit.startsWith("recv");
