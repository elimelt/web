// A set-associative cache that replays a recorded address trace and classifies
// every miss as compulsory, capacity or conflict (Hill's three Cs). No DOM
// access, so the build, the browser and the tests all run the same code.
//
// The cache is write-allocate, so a store is looked up and filled like a load.
// An access that straddles two blocks touches both and misses if either
// misses, as in Valgrind's Cachegrind. Classification, per missing access:
//   compulsory  some block it touches had never been referenced before;
//   capacity    otherwise, if a fully associative LRU cache with the same
//               number of blocks also misses;
//   conflict    otherwise (the fully associative cache would have hit).

import { mulberry32 } from "../../shared/random";
import { ENCODED, type EncodedTrace } from "./traces";

export type Policy = "lru" | "fifo" | "random";
export type Outcome = "hit" | "compulsory" | "capacity" | "conflict";
export const OUTCOMES: Outcome[] = ["hit", "compulsory", "capacity", "conflict"];

export interface Config {
  /** Capacity in bytes. */
  size: number;
  /** Blocks per set; 0 means fully associative. */
  ways: number;
  /** Block (line) size in bytes, a power of two. */
  block: number;
  policy: Policy;
  seed?: number;
}

export interface Access {
  /** 0 load, 1 store. */
  op: number;
  addr: number;
  size: number;
}

export interface Geometry {
  lines: number;
  sets: number;
  ways: number;
  offsetBits: number;
  indexBits: number;
}

const log2 = (x: number): number => Math.round(Math.log2(x));

export function geometry(cfg: Config): Geometry {
  const lines = Math.floor(cfg.size / cfg.block);
  const ways = cfg.ways === 0 || cfg.ways > lines ? lines : cfg.ways;
  const sets = Math.floor(lines / ways);
  return { lines, sets, ways, offsetBits: log2(cfg.block), indexBits: log2(sets) };
}

/** The tag, set index and byte offset of an address. Exact for addresses below 2^53. */
export function split(addr: number, g: Geometry): { tag: number; set: number; offset: number } {
  const block = Math.floor(addr / 2 ** g.offsetBits);
  return { tag: Math.floor(block / g.sets), set: block % g.sets, offset: addr - block * 2 ** g.offsetBits };
}

export type Tally = Record<Outcome, number> & { accesses: number };

export const emptyTally = (): Tally => ({ accesses: 0, hit: 0, compulsory: 0, capacity: 0, conflict: 0 });

export interface StepResult {
  outcome: Outcome;
  /** First block the access touched, its set and the way it now occupies. */
  block: number;
  set: number;
  way: number;
  /** The block it evicted from that way, or -1. */
  evicted: number;
}

/** Fully associative LRU over block numbers, using Map insertion order. */
class FullLru {
  private m = new Map<number, true>();
  constructor(private cap: number) {}
  access(b: number): boolean {
    if (this.m.has(b)) {
      this.m.delete(b);
      this.m.set(b, true);
      return true;
    }
    if (this.m.size >= this.cap) this.m.delete(this.m.keys().next().value as number);
    this.m.set(b, true);
    return false;
  }
}

export class Sim {
  readonly g: Geometry;
  /** Block held by each way, set-major (set * ways + way); -1 when empty. */
  readonly blocks: Float64Array;
  /** Time of last use (LRU) or of fill (FIFO), per way. */
  private stamp: Float64Array;
  private fa: FullLru;
  private seen = new Set<number>();
  private rand: () => number;
  private clock = 0;
  readonly tally: Tally = emptyTally();

  constructor(readonly cfg: Config) {
    this.g = geometry(cfg);
    this.blocks = new Float64Array(this.g.lines).fill(-1);
    this.stamp = new Float64Array(this.g.lines);
    this.fa = new FullLru(this.g.lines);
    this.rand = mulberry32(cfg.seed ?? 1);
  }

  /** Look up one block; returns [hit, way, evicted block or -1]. */
  private touch(b: number): [boolean, number, number] {
    const { sets, ways } = this.g;
    const base = (b % sets) * ways;
    const now = ++this.clock;
    let free = -1;
    for (let w = 0; w < ways; w++) {
      const held = this.blocks[base + w];
      if (held === b) {
        if (this.cfg.policy === "lru") this.stamp[base + w] = now;
        return [true, w, -1];
      }
      if (held < 0 && free < 0) free = w;
    }
    let way = free;
    if (way < 0) {
      if (this.cfg.policy === "random") way = Math.floor(this.rand() * ways);
      else {
        way = 0;
        for (let w = 1; w < ways; w++) if (this.stamp[base + w] < this.stamp[base + way]) way = w;
      }
    }
    const evicted = this.blocks[base + way];
    this.blocks[base + way] = b;
    this.stamp[base + way] = now;
    return [false, way, evicted];
  }

  access(a: Access): StepResult {
    const bits = this.g.offsetBits;
    const b1 = Math.floor(a.addr / 2 ** bits);
    const b2 = Math.floor((a.addr + Math.max(a.size, 1) - 1) / 2 ** bits);
    let hit = true;
    let faHit = true;
    let first = false;
    let res: [boolean, number, number] = [true, 0, -1];
    for (let b = b1; b <= b2; b++) {
      const r = this.touch(b);
      if (b === b1) res = r;
      if (!r[0]) hit = false;
      if (!this.fa.access(b)) faHit = false;
      if (!this.seen.has(b)) {
        this.seen.add(b);
        first = true;
      }
    }
    const outcome: Outcome = hit ? "hit" : first ? "compulsory" : faHit ? "conflict" : "capacity";
    this.tally.accesses++;
    this.tally[outcome]++;
    return { outcome, block: b1, set: b1 % this.g.sets, way: res[1], evicted: res[2] };
  }
}

export function run(trace: readonly Access[], cfg: Config, upto = trace.length): { sim: Sim; last?: StepResult } {
  const sim = new Sim(cfg);
  let last: StepResult | undefined;
  for (let i = 0; i < upto; i++) last = sim.access(trace[i]);
  return { sim, last };
}

/** Inverse of encode_trace.py: LZ77 tokens of 2 * (delta from the previous access with the same op) + op. */
export function decode(e: EncodedTrace): Access[] {
  const tok: number[] = [];
  for (const item of e.lz) {
    if (Array.isArray(item)) {
      const [d, len] = item;
      for (let k = 0; k < len; k++) tok.push(tok[tok.length - d]);
    } else tok.push(item);
  }
  const prev = [e.src, e.dst];
  return tok.map((t) => {
    const op = ((t % 2) + 2) % 2;
    const addr = prev[op] + (t - op) / 2;
    prev[op] = addr;
    return { op, addr, size: 8 };
  });
}

export interface Trace {
  name: string;
  n: number;
  pitch: number;
  src: number;
  dst: number;
  accesses: Access[];
}

const decoded = new Map<string, Trace>();

export function trace(name: string): Trace {
  let t = decoded.get(name);
  if (!t) {
    const e = ENCODED.find((x) => x.name === name) ?? ENCODED[0];
    t = { name: e.name, n: e.n, pitch: e.pitch, src: e.src, dst: e.dst, accesses: decode(e) };
    decoded.set(e.name, t);
  }
  return t;
}

export const TRACE_NAMES = ENCODED.map((e) => e.name);

/** Which matrix element range a block holds, e.g. "src[3][8..15]". */
export function describeBlock(t: Trace, block: number, blockBytes: number): string {
  const lo = block * blockBytes;
  const hi = lo + blockBytes;
  const bytes = t.n * t.pitch * 8;
  for (const [name, base] of [["src", t.src], ["dst", t.dst]] as const) {
    if (hi > base && lo < base + bytes) {
      const first = Math.max(0, Math.ceil((lo - base) / 8));
      const last = Math.min(t.n * t.pitch - 1, Math.floor((hi - base) / 8) - 1);
      const r1 = Math.floor(first / t.pitch);
      const r2 = Math.floor(last / t.pitch);
      const c1 = first % t.pitch;
      const c2 = last % t.pitch;
      const col = (c: number) => (c >= t.n ? `pad` : String(c));
      if (r1 === r2) return c1 === c2 ? `${name}[${r1}][${col(c1)}]` : `${name}[${r1}][${col(c1)}..${col(c2)}]`;
      return `${name}[${r1}][${col(c1)}]..[${r2}][${col(c2)}]`;
    }
  }
  return `block ${block}`;
}

/** Which matrix an address lies in: 0 src, 1 dst, -1 neither. */
export function matrixOf(t: Trace, addr: number): number {
  const bytes = t.n * t.pitch * 8;
  if (addr >= t.src && addr < t.src + bytes) return 0;
  if (addr >= t.dst && addr < t.dst + bytes) return 1;
  return -1;
}
