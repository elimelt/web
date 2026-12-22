// The CIDR aggregation model: a provider holds 198.18.0.0/18, the 64 /24
// blocks 198.18.0.0/24 to 198.18.63.0/24, and assigns them to customers.
//
// - A multihomed customer's blocks must stay visible on their own, so the
//   customer's exact prefix cover (the fewest aligned prefixes whose union is
//   exactly its blocks) appears in every default-free-zone table, beside the
//   provider's /18.
// - Inside the provider, the fewest prefixes that forward every block to its
//   customer under longest-prefix match come from a dynamic program over the
//   binary prefix tree (the optimal routing table construction of Draves,
//   King, Venkatachary and Zill, 1999). Unassigned blocks are discarded by
//   the provider's route for its own /18, and a more-specific discard route
//   may punch a hole in a customer's prefix.

export const CELLS = 64;
export const BASE_LEN = 18;
export const CUSTOMERS = ["A", "B", "C", "D", "E"];
/** The label of an unassigned block, and of a discard route. */
export const NONE = -1;

export interface Prefix {
  /** Prefix length, 18 to 24. */
  len: number;
  /** First /24 block it covers. */
  start: number;
}

export interface Route extends Prefix {
  /** Customer index, or NONE for a discard route. */
  to: number;
}

export const size = (p: Prefix) => 1 << (24 - p.len);
export const contains = (p: Prefix, cell: number) => cell >= p.start && cell < p.start + size(p);
export const text = (p: Prefix) => `198.18.${p.start}.0/${p.len}`;

/** The fewest aligned prefixes whose union is exactly the given blocks. */
export function exactCover(cells: Set<number>, start = 0, len = BASE_LEN): Prefix[] {
  const n = 1 << (24 - len);
  let count = 0;
  for (let c = start; c < start + n; c++) if (cells.has(c)) count++;
  if (count === 0) return [];
  if (count === n) return [{ len, start }];
  return [...exactCover(cells, start, len + 1), ...exactCover(cells, start + n / 2, len + 1)];
}

/** Longest-prefix match: the route whose prefix is longest among those containing the block, or null. */
export function lookup<T extends Prefix>(table: T[], cell: number): T | null {
  let best: T | null = null;
  for (const r of table) if (contains(r, cell) && (!best || r.len > best.len)) best = r;
  return best;
}

/**
 * The fewest routes that forward each block to labels[block] under
 * longest-prefix match, given that a covering route already forwards
 * everything to `inherited` (the provider's /18 discard route by default).
 */
export function minimalTable(labels: number[], inherited = NONE, start = 0, len = BASE_LEN): Route[] {
  const choices = [...new Set(labels.slice(start, start + (1 << (24 - len))))];
  const memo = new Map<string, number>();
  // cost(start, len, inh): fewest routes inside this subtree given inherited label inh.
  const cost = (s: number, l: number, inh: number): number => {
    const key = `${s}/${l}/${inh}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let best: number;
    if (l === 24) best = labels[s] === inh ? 0 : 1;
    else {
      const half = 1 << (23 - l);
      best = cost(s, l + 1, inh) + cost(s + half, l + 1, inh);
      for (const c of choices) if (c !== inh) best = Math.min(best, 1 + cost(s, l + 1, c) + cost(s + half, l + 1, c));
    }
    memo.set(key, best);
    return best;
  };
  const build = (s: number, l: number, inh: number): Route[] => {
    const target = cost(s, l, inh);
    if (l === 24) return labels[s] === inh ? [] : [{ len: 24, start: s, to: labels[s] }];
    const half = 1 << (23 - l);
    if (cost(s, l + 1, inh) + cost(s + half, l + 1, inh) === target) return [...build(s, l + 1, inh), ...build(s + half, l + 1, inh)];
    for (const c of choices) {
      if (c !== inh && 1 + cost(s, l + 1, c) + cost(s + half, l + 1, c) === target) {
        return [{ len: l, start: s, to: c }, ...build(s, l + 1, c), ...build(s + half, l + 1, c)];
      }
    }
    throw new Error("no optimal choice found");
  };
  return build(start, len, inherited);
}

export interface Announcement extends Prefix {
  /** The customer that originates a more-specific, or null for the provider's aggregate. */
  origin: number | null;
}

export interface Result {
  /** What the default-free zone carries for this /18. */
  dfz: Announcement[];
  /** The provider's own forwarding entries for its customers. */
  internal: Route[];
  /** Blocks assigned, which is also the route count without aggregation. */
  assigned: number;
}

export function analyze(labels: number[], multihomed: boolean[]): Result {
  const dfz: Announcement[] = [{ len: BASE_LEN, start: 0, origin: null }];
  CUSTOMERS.forEach((_, c) => {
    if (!multihomed[c]) return;
    const cells = new Set<number>();
    labels.forEach((l, i) => l === c && cells.add(i));
    for (const p of exactCover(cells)) dfz.push({ ...p, origin: c });
  });
  return { dfz, internal: minimalTable(labels), assigned: labels.filter((l) => l !== NONE).length };
}

/**
 * Where a packet for a block ends up when it enters from the default-free
 * zone: the more-specific's origin if one matches, otherwise the provider,
 * which then forwards with its internal table.
 */
export function deliver(labels: number[], r: Result, cell: number): number {
  const a = lookup(r.dfz, cell);
  if (!a) return NONE;
  if (a.origin !== null) return a.origin;
  const route = lookup(r.internal, cell);
  return route ? route.to : NONE;
}

/** The example: blocks of several sizes, two customers multihomed. */
export function example(): { labels: number[]; multihomed: boolean[] } {
  const labels = new Array(CELLS).fill(NONE);
  const fill = (c: number, cells: number[]) => cells.forEach((i) => (labels[i] = c));
  fill(0, Array.from({ length: 16 }, (_, i) => i)); // A: 198.18.0.0/20
  fill(1, Array.from({ length: 8 }, (_, i) => 16 + i)); // B: 198.18.16.0/21
  fill(2, [24, 25, 26, 27]); // C: 198.18.24.0/22
  fill(3, [32, 33, 34, 35, 36, 38]); // D: six blocks, not aligned
  fill(4, [40, 41, 50]); // E: three scattered blocks
  return { labels, multihomed: [false, false, true, false, true] };
}
