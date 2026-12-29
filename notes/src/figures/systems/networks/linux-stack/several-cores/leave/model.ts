// How Linux picks one socket of an SO_REUSEPORT group. The group is an array;
// a packet's hash, scaled to its length, is the index. reuseport_select_sock_by_hash
// and __reuseport_detach_sock in net/core/sock_reuseport.c.

/** reciprocal_scale(): where the hash falls when 0 .. 2^32 is cut into n equal parts. */
export const scale = (hash: number, n: number): number => Number((BigInt(hash) * BigInt(n)) >> 32n);

/** The socket that leaves is replaced by the last one, and the array gets shorter. */
export function leave(group: number[], server: number): number[] {
  const i = group.indexOf(server);
  if (i < 0) return group;
  const out = group.slice();
  out[i] = out[out.length - 1];
  out.pop();
  return out;
}

/** A socket that joins goes to the end. */
export const join = (group: number[], server: number): number[] => [...group, server];

export const pick = (group: number[], hash: number): number => group[scale(hash, group.length)];

/** What a flow is when the group changes. The last three are connections, in the order of their lives. */
export type Kind = "udp" | "half" | "waiting" | "accepted";
export type Fate = "same" | "moved" | "lost";

/**
 * What becomes of a flow of `before` once the group is `after`.
 * Datagrams are looked up again each time. A connection keeps the server that its first packet found, so only that one
 * can lose it, by closing its listening socket before accept(). With net.ipv4.tcp_migrate_req another server gets it.
 */
export function fate(kind: Kind, hash: number, before: number[], after: number[], migrate = false): { fate: Fate; server: number | null } {
  const was = pick(before, hash);
  if (kind === "udp") {
    const now = after.length ? pick(after, hash) : null;
    return { fate: now === was ? "same" : "moved", server: now };
  }
  if (kind === "accepted" || after.includes(was)) return { fate: "same", server: was };
  return migrate && after.length ? { fate: "moved", server: pick(after, hash) } : { fate: "lost", server: null };
}

export const SERVERS = [0, 1, 2, 3];
export const NAMES = "ABCD";
export type Mode = "udp" | "tcp" | "migrate";
export interface State { gone: number; mode: Mode }

/** 48 hashes that Linux computed for flows of the recorded run with four servers, in order of size. */
export const HASHES: number[] = [4544220, 35888046, 175522947, 224863120, 309864344, 456371987, 532389996, 539338122, 548151426, 712475606, 766616869, 791857362, 988626224, 1108683453, 1128365579, 1310189514, 1372028965, 1538469729, 1629458849, 1717270133, 1749002123, 1870131452, 1883029019, 2001078555, 2070729568, 2165558546, 2211847782, 2253501477, 2441661737, 2596895165, 2648140867, 2725330014, 2816014565, 3034878289, 3202975379, 3312026503, 3339313232, 3416578319, 3498278735, 3686765514, 3695650275, 3885902291, 4078650388, 4106573940, 4106723869, 4143505744, 4215990088, 4288651037];

/** In the figure a third of the connections are accepted, and the others wait or are still opening. */
export const kindOf = (i: number, mode: Mode): Kind => (mode === "udp" ? "udp" : i % 3 === 1 ? "accepted" : i % 3 ? "waiting" : "half");

export interface Mark { hash: number; kind: Kind; was: number; now: number | null; fate: Fate }

export function marks(s: State): Mark[] {
  const after = leave(SERVERS, s.gone);
  return HASHES.map((hash, i) => {
    const kind = kindOf(i, s.mode);
    const f = fate(kind, hash, SERVERS, after, s.mode === "migrate");
    return { hash, kind, was: pick(SERVERS, hash), now: f.server, fate: f.fate };
  });
}
