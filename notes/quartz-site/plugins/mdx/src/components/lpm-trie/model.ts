// Longest-prefix-match model for the LpmTrie figure, free of the DOM.
//
// The table is every prefix that a BGP table of 13 May 2014 (RouteViews,
// as converted by pyasn) held inside 145.128.0.0/10, with its origin AS, plus
// a default route added for illustration. The figure builds a binary trie
// and a path-compressed trie from it and steps a lookup through the latter.

export interface Route {
  net: number; // network address as an unsigned 32-bit integer
  len: number; // prefix length
  label: string; // what the route leads to, e.g. "AS1136"
}

export const TABLE_SOURCE: [string, string][] = [
  ["0.0.0.0/0", "default"],
  ["145.128.0.0/10", "AS1103"],
  ["145.128.0.0/16", "AS1136"],
  ["145.128.0.0/17", "AS1136"],
  ["145.128.0.0/20", "AS59524"],
  ["145.128.13.0/26", "AS59524"],
  ["145.128.14.0/27", "AS59524"],
  ["145.128.14.248/29", "AS59524"],
  ["145.128.128.0/17", "AS1136"],
  ["145.129.0.0/16", "AS5432"],
  ["145.131.128.0/19", "AS28685"],
];

export interface Preset {
  key: string;
  addr: string;
  label: string;
}

export const PRESETS: Preset[] = [
  { key: "p29", addr: "145.128.14.250", label: "145.128.14.250 (/29)" },
  { key: "p27", addr: "145.128.14.9", label: "145.128.14.9 (/27)" },
  { key: "p17", addr: "145.128.200.1", label: "145.128.200.1 (/17)" },
  { key: "p16", addr: "145.129.7.7", label: "145.129.7.7 (/16)" },
  { key: "p10", addr: "145.131.200.7", label: "145.131.200.7 (/10)" },
  { key: "p0", addr: "192.0.2.1", label: "192.0.2.1 (default)" },
];

export function presetKey(v: unknown): string {
  return PRESETS.some((p) => p.key === v) ? (v as string) : PRESETS[0].key;
}

export const mask = (len: number): number => (len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0);
export const bit = (a: number, i: number): number => (a >>> (31 - i)) & 1;

/** Parses dotted-quad IPv4; returns null for anything else. */
export function parseIPv4(s: string): number | null {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) return null;
  return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}

export function formatIPv4(a: number): string {
  return [a >>> 24, (a >>> 16) & 255, (a >>> 8) & 255, a & 255].join(".");
}

export function formatPrefix(net: number, len: number): string {
  return `${formatIPv4(net)}/${len}`;
}

export function parseTable(src: [string, string][] = TABLE_SOURCE): Route[] {
  return src.map(([p, label]) => {
    const [a, l] = p.split("/");
    const net = parseIPv4(a);
    const len = Number(l);
    if (net === null || !(len >= 0 && len <= 32) || (net & ~mask(len)) >>> 0) throw new Error(`bad prefix ${p}`);
    return { net, len, label };
  });
}

/** Linear scan: the longest prefix whose first len bits equal the address's. */
export function linearLpm(table: Route[], a: number): number {
  let best = -1;
  table.forEach((r, i) => {
    if (((a & mask(r.len)) >>> 0) === r.net && (best < 0 || r.len > table[best].len)) best = i;
  });
  return best;
}

// ---------- binary trie: one node per bit ----------
interface BNode {
  ch: [number, number];
  route: number;
}

export function binaryTrie(table: Route[]): BNode[] {
  const t: BNode[] = [{ ch: [-1, -1], route: -1 }];
  table.forEach((r, i) => {
    let x = 0;
    for (let d = 0; d < r.len; d++) {
      const b = bit(r.net, d);
      if (t[x].ch[b] < 0) {
        t[x].ch[b] = t.length;
        t.push({ ch: [-1, -1], route: -1 });
      }
      x = t[x].ch[b];
    }
    t[x].route = i;
  });
  return t;
}

/** Nodes a binary-trie lookup visits (one per bit until the path ends) and the match. */
export function binaryLookup(t: BNode[], a: number): { visits: number; route: number } {
  let x = 0;
  let route = -1;
  let visits = 0;
  for (let d = 0; ; d++) {
    visits++;
    if (t[x].route >= 0) route = t[x].route;
    if (d === 32) break;
    const c = t[x].ch[bit(a, d)];
    if (c < 0) break;
    x = c;
  }
  return { visits, route };
}

// ---------- path-compressed trie ----------
export interface PNode {
  key: number; // the node's bits, left-aligned; bits at and after len are 0
  len: number; // bits fixed on the path from the root
  route: number; // index into the table, or -1 for a branch point
  ch: [number, number];
  parent: number;
  depth: number; // edges from the root
}

/**
 * Collapses every binary-trie node that holds no route and has one child.
 * Nodes come out in preorder with the 0-child first, so they can be listed as
 * rows of an indented tree.
 */
export function compressedTrie(table: Route[]): PNode[] {
  const b = binaryTrie(table);
  const out: PNode[] = [];
  const visit = (x0: number, key0: number, len0: number, parent: number, depth: number): number => {
    let x = x0;
    let key = key0;
    let len = len0;
    while (b[x].route < 0 && (b[x].ch[0] < 0) !== (b[x].ch[1] < 0)) {
      const k = b[x].ch[1] >= 0 ? 1 : 0;
      key = (key | (k << (31 - len))) >>> 0;
      len++;
      x = b[x].ch[k];
    }
    const me = out.length;
    out.push({ key, len, route: b[x].route, ch: [-1, -1], parent, depth });
    for (const k of [0, 1] as const) {
      const c = b[x].ch[k];
      if (c >= 0) out[me].ch[k] = visit(c, (key | (k << (31 - len))) >>> 0, len + 1, me, depth + 1);
    }
    return me;
  };
  visit(0, 0, 0, -1, 0);
  return out;
}

export interface Step {
  node: number;
  /** Bits of the address compared at this node: [from, to). */
  from: number;
  to: number;
  /** First differing bit, or -1 if the node's bits all match. */
  mismatch: number;
  /** Best route after this step (index into the table), or -1. */
  best: number;
  /** Why the walk ends here, or null if it continues. */
  stop: null | "mismatch" | "leaf" | "no-child" | "full";
  /** Bit used to choose the next child, or -1. */
  nextBit: number;
}

export interface Lookup {
  addr: number;
  steps: Step[];
  route: number; // final match, or -1
  candidates: number[]; // routes matched on the way, shortest first
  binaryVisits: number;
}

export function lookup(table: Route[], trie: PNode[], bt: BNode[], a: number): Lookup {
  const steps: Step[] = [];
  const candidates: number[] = [];
  let best = -1;
  let x = 0;
  let from = 0;
  for (;;) {
    const n = trie[x];
    const diff = ((a ^ n.key) & mask(n.len)) >>> 0;
    let mismatch = -1;
    if (diff) mismatch = Math.clz32(diff);
    let stop: Step["stop"] = null;
    let nextBit = -1;
    if (mismatch >= 0) stop = "mismatch";
    else {
      if (n.route >= 0) {
        best = n.route;
        candidates.push(n.route);
      }
      if (n.len === 32) stop = "full";
      else if (n.ch[0] < 0 && n.ch[1] < 0) stop = "leaf";
      else {
        nextBit = n.len;
        if (n.ch[bit(a, n.len)] < 0) stop = "no-child";
      }
    }
    steps.push({ node: x, from, to: n.len, mismatch, best, stop, nextBit });
    if (stop) break;
    from = n.len;
    x = n.ch[bit(a, n.len)];
  }
  return { addr: a, steps, route: best, candidates, binaryVisits: binaryLookup(bt, a).visits };
}

/**
 * The prefixes an address can match form a chain of nested routes, shortest
 * first. Returns, for each position k in such a chain, the widest label (in
 * characters) any chain has there, so a reserved row of chips that wide is
 * at least as tall as the chips of any address.
 */
export function widestChain(table: Route[]): string[] {
  const out: string[] = [];
  table.forEach((r) => {
    const chain = table
      .filter((q) => q.len <= r.len && ((r.net & mask(q.len)) >>> 0) === q.net)
      .sort((x, y) => x.len - y.len)
      .map((q) => formatPrefix(q.net, q.len));
    chain.forEach((p, k) => {
      if (out[k] === undefined || p.length > out[k].length) out[k] = p;
    });
  });
  return out;
}

export function bits32(a: number): string {
  return (a >>> 0).toString(2).padStart(32, "0");
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
