// Consistent hashing on a line: every server's name is hashed to some points,
// and a key belongs to the first point at or after its own hash, going round
// from the end to the start. No table is kept; the names decide everything.

const SPACE = 2 ** 32;

/** 32-bit MurmurHash3 (x86_32) of a string's UTF-8 bytes. */
export function murmur3(text: string, seed = 0): number {
  const bytes = new TextEncoder().encode(text);
  const mix = (k: number): number => {
    k = Math.imul(k, 0xcc9e2d51);
    k = (k << 15) | (k >>> 17);
    return Math.imul(k, 0x1b873593);
  };
  let h = seed >>> 0;
  const whole = bytes.length - (bytes.length % 4);
  for (let i = 0; i < whole; i += 4) {
    h ^= mix(bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24));
    h = (h << 13) | (h >>> 19);
    h = (Math.imul(h, 5) + 0xe6546b64) | 0;
  }
  let rest = 0;
  for (let i = bytes.length - 1; i >= whole; i--) rest = (rest << 8) | bytes[i];
  if (bytes.length > whole) h ^= mix(rest);
  h ^= bytes.length;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export interface Piece {
  /** Start and length as shares of the whole range of hashes. */
  at: number;
  size: number;
  owner: string;
}

/** The pieces the points cut the range into, from hash 0 up. */
export function pieces(names: string[], points: number): Piece[] {
  const marks = names
    .flatMap((owner) => Array.from({ length: points }, (_, i) => ({ owner, pos: murmur3(`${owner}#${i}`) })))
    .sort((a, b) => a.pos - b.pos || (a.owner < b.owner ? -1 : 1));
  const out: Piece[] = [];
  let at = 0;
  for (const m of marks) {
    // The point itself belongs to the piece that it ends.
    const end = (m.pos + 1) / SPACE;
    if (end > at) out.push({ at, size: end - at, owner: m.owner });
    at = end;
  }
  if (at < 1) out.push({ at, size: 1 - at, owner: marks[0].owner });
  return out;
}

export interface Join {
  points: number;
  /** What the new server takes, with the server each piece came from. */
  taken: (Piece & { from: string })[];
  share: number;
  donors: number;
  /** Where the old servers' pieces begin, for the ticks. */
  cuts: number[];
}

/** What a new server takes over when it joins the old ones. */
export function join(old: string[], added: string, points: number): Join {
  const before = pieces(old, points);
  const mine = pieces([...old, added], points).filter((p) => p.owner === added);
  const taken: Join["taken"] = [];
  for (const p of mine) {
    // A new piece ends at a point of the new server and starts at any other point, so it lies in one old piece.
    const from = before.find((b) => p.at >= b.at - 1e-15 && p.at < b.at + b.size)!;
    taken.push({ ...p, from: from.owner });
  }
  return {
    points,
    taken,
    share: taken.reduce((s, p) => s + p.size, 0),
    donors: new Set(taken.map((p) => p.from)).size,
    cuts: before.map((p) => p.at),
  };
}

export const OLD = Array.from({ length: 8 }, (_, i) => `cache-${i + 1}`);
export const ROWS = [1, 8, 64];
