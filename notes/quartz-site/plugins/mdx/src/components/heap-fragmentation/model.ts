// A heap of fixed-size words holding objects, free of the DOM. After marking,
// dead objects are swept onto a free list of coalesced holes in address
// order, and a request is served first-fit from that list; mark-compact
// slides the live objects to the bottom of the heap (Lisp 2 style, keeping
// their order) and bump-allocates above them; a semispace collector copies
// every live object into the other space, here in address order, and
// bump-allocates there. The test checks these against an independent Python
// allocator (garbage-collection-heap-fragmentation/allocator.py).

export interface Obj {
  id: string;
  start: number;
  size: number;
  live: boolean;
}

export interface Hole {
  start: number;
  size: number;
}

export const HEAP = 48;

const byStart = (objs: Obj[]) => [...objs].sort((a, b) => a.start - b.start);

/** The free list after sweeping: maximal runs of words not covered by a live object, in address order. */
export function holes(objs: Obj[], heap = HEAP): Hole[] {
  const used = new Array<boolean>(heap).fill(false);
  for (const o of objs) if (o.live) for (let w = o.start; w < o.start + o.size; w++) used[w] = true;
  const out: Hole[] = [];
  for (let w = 0; w < heap; ) {
    if (used[w]) {
      w++;
      continue;
    }
    const s = w;
    while (w < heap && !used[w]) w++;
    out.push({ start: s, size: w - s });
  }
  return out;
}

export const liveWords = (objs: Obj[]) => objs.filter((o) => o.live).reduce((s, o) => s + o.size, 0);
export const freeWords = (objs: Obj[], heap = HEAP) => heap - liveWords(objs);

/** First fit: the address of the first hole of at least n words, or null. */
export function firstFit(objs: Obj[], n: number, heap = HEAP): number | null {
  const h = holes(objs, heap).find((x) => x.size >= n);
  return h ? h.start : null;
}

export interface Moved {
  /** Live objects at their new addresses, in address order. */
  objs: Obj[];
  /** Ids of the objects whose address changed. */
  moved: string[];
  /** Words written to move objects. */
  words: number;
  /** The bump pointer after collection. */
  top: number;
}

/** Sliding compaction: each live object moves down to the sum of the sizes of the live objects below it. */
export function compact(objs: Obj[]): Moved {
  let top = 0;
  const out: Obj[] = [];
  const moved: string[] = [];
  let words = 0;
  for (const o of byStart(objs)) {
    if (!o.live) continue;
    if (o.start !== top) {
      moved.push(o.id);
      words += o.size;
    }
    out.push({ ...o, start: top });
    top += o.size;
  }
  return { objs: out, moved, words, top };
}

/** Semispace copying: every live object is copied into the empty space; the copy order here is address order. */
export function copy(objs: Obj[]): Moved {
  const c = compact(objs);
  const live = c.objs;
  return { objs: live, moved: live.map((o) => o.id), words: c.top, top: c.top };
}

/** A bump allocation of n words at top succeeds when it fits below the end of the space. */
export const bumpFits = (top: number, n: number, space = HEAP) => top + n <= space;

// ---- Editing.

export function toggle(objs: Obj[], id: string): Obj[] {
  return objs.map((o) => (o.id === id ? { ...o, live: !o.live } : o));
}

/** Sweeps the dead objects away and places a new live object of n words at addr. */
export function place(objs: Obj[], addr: number, n: number, id: string): Obj[] {
  return byStart([...objs.filter((o) => o.live), { id, start: addr, size: n, live: true }]);
}

/** The next unused one- or two-letter name. */
export function nextId(objs: Obj[]): string {
  const used = new Set(objs.map((o) => o.id));
  for (let i = 0; ; i++) {
    const name = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26));
    if (!used.has(name)) return name;
  }
}

/** The starting heap: 16 objects filling 48 words, five of them dead, leaving 14 free words whose largest hole is 4. */
export const START: [number, boolean][] = [
  [4, true],
  [2, false],
  [3, true],
  [3, false],
  [5, true],
  [1, false],
  [3, false],
  [4, true],
  [2, true],
  [3, false],
  [4, true],
  [2, true],
  [2, false],
  [5, true],
  [3, true],
  [2, true],
];

export function startHeap(): Obj[] {
  let at = 0;
  return START.map(([size, live], i) => {
    const o = { id: String.fromCharCode(65 + i), start: at, size, live };
    at += size;
    return o;
  });
}

export const START_REQUEST = 6;
