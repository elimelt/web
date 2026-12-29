// The paths of Linux 7.4's slab allocator (mm/slub.c) for one cache, one CPU and one
// memory node: two arrays of pointers on the CPU, a store of whole arrays, a list of
// partly free slabs, and new slabs. Names in comments are the kernel's functions.
// kernel.test.ts compares every step with a kernel that ran the same calls.

export interface Shape {
  objects: number; // per slab
  pages: number; // per slab
  sheaf: number; // pointers one array holds
  minPartial: number; // partly free slabs above which an empty one is given back
}

export interface Obj {
  slab: number;
}

/** Where a call ended up. The first two never leave the CPU's own arrays. */
export type Path = "array" | "swap" | "store" | "slabs";

export interface Step {
  path: Path;
  slabs: number;
  partial: number;
  main: number;
  spare: number; // -1: none
  full: number;
  empty: number;
  /** Slabs taken from the page allocator and given back during this call. */
  taken: number;
  returned: number;
  /** Times this call went to a page to take objects from it or put some back. */
  visits: number;
  /** A new, empty array had to be allocated. */
  arrayMade: boolean;
}

const FULL_MAX = 10; // MAX_FULL_SHEAVES

interface Slab {
  id: number;
  free: Obj[];
  used: number;
}

export class Cache {
  slabs = new Map<number, Slab>();
  partial: Slab[] = [];
  main: Obj[] = [];
  spare: Obj[] | null = null;
  full: Obj[][] = [];
  empty = 0;
  taken = 0;
  returned = 0;
  private visits = 0;
  private arrayMade = false;
  readonly k: Shape;
  private next = 0;

  constructor(k: Shape) {
    this.k = k;
  }

  private step(path: Path, taken: number, returned: number): Step {
    const { visits, arrayMade } = this;
    this.visits = 0;
    this.arrayMade = false;
    return {
      path,
      visits,
      arrayMade,
      slabs: this.slabs.size,
      partial: this.partial.length,
      main: this.main.length,
      spare: this.spare ? this.spare.length : -1,
      full: this.full.length,
      empty: this.empty,
      taken: this.taken - taken,
      returned: this.returned - returned,
    };
  }

  alloc(): { obj: Obj; step: Step } {
    const { taken, returned } = this;
    const path = this.main.length ? "array" : this.replaceEmpty();
    return { obj: this.main.pop()!, step: this.step(path, taken, returned) };
  }

  free(obj: Obj): Step {
    const { taken, returned } = this;
    const path = this.main.length < this.k.sheaf ? "array" : this.replaceFull();
    this.main.push(obj);
    return this.step(path, taken, returned);
  }

  // __pcs_replace_empty_main
  private replaceEmpty(): Path {
    if (this.spare?.length) {
      [this.main, this.spare] = [this.spare, this.main];
      return "swap";
    }
    if (this.full.length) {
      this.main = this.full.shift()!;
      this.empty++;
      return "store";
    }
    if (this.spare) this.spare = null;
    else this.emptyArray();
    const filled = this.refill(this.k.sheaf);
    if (!this.spare) this.spare = this.main;
    else this.empty++;
    this.main = filled;
    return "slabs";
  }

  // barn_get_empty_sheaf, or alloc_empty_sheaf when the store has none
  private emptyArray(): void {
    if (this.empty) this.empty--;
    else this.arrayMade = true;
  }

  // refill_objects
  private refill(want: number): Obj[] {
    const got: Obj[] = [];
    // get_partial_node_bulk: slabs from the front until they hold enough
    let n = 0;
    let sum = 0;
    while (n < this.partial.length && sum < want) sum += this.partial[n++].free.length;
    const picked = this.partial.splice(0, n);
    for (const s of picked) {
      this.visits++;
      while (s.free.length && got.length < want) got.push(this.hand(s));
      if (s.free.length) this.partial.push(s);
    }
    while (got.length < want) {
      const s: Slab = { id: this.next++, free: [], used: 0 };
      for (let i = 0; i < this.k.objects; i++) s.free.push({ slab: s.id });
      this.slabs.set(s.id, s);
      this.taken++;
      this.visits++;
      while (s.free.length && got.length < want) got.push(this.hand(s));
      if (s.free.length) this.partial.unshift(s);
    }
    return got;
  }

  private hand(s: Slab): Obj {
    s.used++;
    return s.free.pop()!;
  }

  // __pcs_replace_full_main
  private replaceFull(): Path {
    if (!this.spare) {
      this.emptyArray();
      this.spare = this.main;
      this.main = [];
      return "store";
    }
    if (this.spare.length < this.k.sheaf) {
      [this.main, this.spare] = [this.spare, this.main];
      return "swap";
    }
    if (this.full.length < FULL_MAX) {
      this.emptyArray();
      this.full.unshift(this.main);
      this.main = [];
      return "store";
    }
    this.flush(this.spare);
    this.spare = this.main;
    this.main = [];
    return "slabs";
  }

  // __kmem_cache_free_bulk with build_detached_freelist
  private flush(p: Obj[]): void {
    let size = p.length;
    while (size) {
      const head = p[--size];
      const batch = [head];
      let same = size;
      let look = 3;
      while (size) {
        const o = p[--size];
        if (o.slab === head.slab) {
          batch.push(o);
          same--;
          if (size !== same) [p[size], p[same]] = [p[same], p[size]];
          continue;
        }
        if (!--look) break;
      }
      size = same;
      this.give(this.slabs.get(head.slab)!, batch);
    }
  }

  // __slab_free
  private give(s: Slab, batch: Obj[]): void {
    this.visits++;
    const wasFull = s.free.length === 0;
    s.free.push(...batch);
    s.used -= batch.length;
    if (!wasFull && s.used) return;
    if (!s.used && this.partial.length >= this.k.minPartial) {
      if (!wasFull) this.partial.splice(this.partial.indexOf(s), 1);
      this.slabs.delete(s.id);
      this.returned++;
      return;
    }
    if (wasFull) this.partial.push(s);
  }

  /** Objects that sit in arrays: free for anyone, but not free for their slab. */
  waiting(): number {
    return this.main.length + (this.spare?.length ?? 0) + this.full.length * this.k.sheaf;
  }
}
