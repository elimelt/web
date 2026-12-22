// A port of xv6's user/umalloc.c (Kernighan and Ritchie's malloc), free of
// the DOM, over a simulated heap. Addresses are in 16-byte header units from
// the start of the heap (the break when the process starts); the static
// sentinel `base` lies below the heap, at unit -1, as it does in a real
// process, where it sits in the bss below the heap. Header fields live in a
// map keyed by unit address, written and read exactly where the C code
// writes and reads them. sbrk fails once the heap would exceed HEAP_CAP,
// the simulation's stand-in for running out of memory. The test replays
// random sequences through the real umalloc.c compiled against a stub sbrk.

export const UNIT = 16;
export const MIN_UNITS = 4096;
export const HEAP_CAP = 512 * 1024;
export const BASE = -1;

interface Header {
  ptr: number;
  size: number;
}

export interface MallocLog {
  kind: "malloc";
  nbytes: number;
  nunits: number;
  addr: number | null;
  /** Free blocks examined, in order. */
  visited: number[];
  /** Bytes requested from sbrk, if morecore ran. */
  sbrk: number[];
  /** True when the chosen block was larger than the request and was split. */
  split: boolean;
}

export interface FreeLog {
  kind: "free";
  addr: number;
  units: number;
  mergedNext: boolean;
  mergedPrev: boolean;
}

export type Log = MallocLog | FreeLog;

export class Heap {
  /** Break, in bytes from the heap start. */
  brk = 0;
  private mem = new Map<number, Header>();
  freep: number | null = null;
  /** Allocated blocks: header address -> units, kept for drawing only. */
  allocated = new Map<number, number>();
  sbrkCalls: number[] = [];

  private h(a: number): Header {
    let x = this.mem.get(a);
    if (!x) {
      x = { ptr: 0, size: 0 };
      this.mem.set(a, x);
    }
    return x;
  }

  private sbrk(bytes: number): number | null {
    if (this.brk + bytes > HEAP_CAP) return null;
    const old = this.brk;
    this.brk += bytes;
    this.sbrkCalls.push(bytes);
    return old / UNIT;
  }

  /** free(ap) with ap a data address (header address + 1). Returns what it merged. */
  private freeUnits(ap: number): { mergedNext: boolean; mergedPrev: boolean } {
    const bp = ap - 1;
    let p = this.freep!;
    for (; !(bp > p && bp < this.h(p).ptr); p = this.h(p).ptr)
      if (p >= this.h(p).ptr && (bp > p || bp < this.h(p).ptr)) break;
    const B = this.h(bp);
    const P = this.h(p);
    let mergedNext = false;
    let mergedPrev = false;
    if (bp + B.size === P.ptr) {
      B.size += this.h(P.ptr).size;
      B.ptr = this.h(P.ptr).ptr;
      mergedNext = true;
    } else B.ptr = P.ptr;
    if (p + P.size === bp) {
      P.size += B.size;
      P.ptr = B.ptr;
      mergedPrev = true;
    } else P.ptr = bp;
    this.freep = p;
    return { mergedNext, mergedPrev };
  }

  private morecore(nu: number): number | null {
    if (nu < MIN_UNITS) nu = MIN_UNITS;
    const hp = this.sbrk(nu * UNIT);
    if (hp === null) return null;
    this.h(hp).size = nu;
    this.freeUnits(hp + 1);
    return this.freep;
  }

  malloc(nbytes: number): MallocLog {
    const nunits = Math.floor((nbytes + UNIT - 1) / UNIT) + 1;
    const log: MallocLog = { kind: "malloc", nbytes, nunits, addr: null, visited: [], sbrk: [], split: false };
    const before = this.sbrkCalls.length;
    let prevp = this.freep;
    if (prevp === null) {
      this.h(BASE).ptr = BASE;
      this.freep = prevp = BASE;
      this.h(BASE).size = 0;
    }
    for (let p = this.h(prevp).ptr; ; prevp = p, p = this.h(p).ptr) {
      if (p !== BASE) log.visited.push(p);
      const P = this.h(p);
      if (P.size >= nunits) {
        if (P.size === nunits) this.h(prevp).ptr = P.ptr;
        else {
          P.size -= nunits;
          p += P.size;
          this.h(p).size = nunits;
          log.split = true;
        }
        this.freep = prevp;
        this.allocated.set(p, nunits);
        log.addr = p + 1;
        log.sbrk = this.sbrkCalls.slice(before);
        return log;
      }
      if (p === this.freep) {
        const q = this.morecore(nunits);
        if (q === null) {
          log.sbrk = this.sbrkCalls.slice(before);
          return log;
        }
        p = q;
      }
    }
  }

  free(ap: number): FreeLog {
    const units = this.allocated.get(ap - 1) ?? 0;
    this.allocated.delete(ap - 1);
    const m = this.freeUnits(ap);
    return { kind: "free", addr: ap, units, ...m };
  }

  /** The free list in order from base: [address, units] of each free block. */
  freeList(): Array<[number, number]> {
    if (this.freep === null) return [];
    const out: Array<[number, number]> = [];
    let p = this.h(BASE).ptr;
    let guard = 0;
    while (p !== BASE && guard++ < 100000) {
      out.push([p, this.h(p).size]);
      p = this.h(p).ptr;
    }
    return out;
  }

  /** Every block between the heap start and the break, in address order. */
  blocks(): Array<{ addr: number; units: number; free: boolean }> {
    const all = [
      ...this.freeList().map(([addr, units]) => ({ addr, units, free: true })),
      ...[...this.allocated].map(([addr, units]) => ({ addr, units, free: false })),
    ];
    return all.sort((a, b) => a.addr - b.addr);
  }
}

/** Replays a list of operations: a number allocates that many bytes; "f<i>" frees the i-th successful allocation. */
export function replay(ops: Array<number | string>): { heap: Heap; results: Array<number | null>; logs: Log[] } {
  const heap = new Heap();
  const results: Array<number | null> = [];
  const logs: Log[] = [];
  const got: number[] = [];
  for (const op of ops) {
    if (typeof op === "number") {
      const l = heap.malloc(op);
      logs.push(l);
      results.push(l.addr);
      if (l.addr !== null) got.push(l.addr);
    } else {
      const a = got[Number(op.slice(1))];
      logs.push(heap.free(a));
      results.push(a);
    }
  }
  return { heap, results, logs };
}

export const fmtBytes = (b: number) => (b >= 1024 && b % 1024 === 0 ? `${b / 1024} KB` : b >= 10000 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);
export const fmtAddr = (units: number) => `0x${(units * UNIT).toString(16)}`;
