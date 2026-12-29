// The two file lists of Linux's classic reclaim, following mm/vmscan.c, mm/workingset.c and mm/folio.c of 7.4, for a memory
// group that holds nothing but page cache read with read(). No clock and no chance: the same reads give the same picture.

const MB = 256; // pages
const WANTED = 32; // SWAP_CLUSTER_MAX, and the batch in which lists are scanned

interface Folio {
  file: string;
  /** which folio of the file, counted from its start */
  n: number;
  pages: number;
  referenced: boolean;
  active: boolean;
}
type Shadow = number; // the group's age when the folio was evicted

/** Readahead starts a stream with single pages and quadruples the folio size every MB, up to 1 MiB. Measured with sizes.py. */
const RAMP = [1, 4, 16, 64].flatMap((pages) => Array<number>(MB / pages).fill(pages));
export const pagesOf = (n: number) => RAMP[n] ?? MB;
export const foliosIn = (mb: number) => (mb < 4 ? RAMP.reduce((s, p, i) => s + (firstMb(i) < mb ? 1 : 0), 0) : RAMP.length + mb - 4);
function firstMb(n: number) {
  let at = 0;
  for (let i = 0; i < n; i++) at += pagesOf(i);
  return Math.floor(at / MB);
}
const STARTS = Array.from({ length: 5 }, (_, mb) => foliosIn(mb));
const start = (mb: number) => (mb < 4 ? STARTS[mb] : RAMP.length + mb - 4);

export interface Run {
  hot: boolean;
  active: boolean;
  mb: number;
}

/** A list of folios, oldest first. */
class List {
  pages = 0;
  private a = new Set<Folio>();
  push(f: Folio) {
    this.a.add(f);
    this.pages += f.pages;
  }
  remove(f: Folio) {
    this.a.delete(f);
    this.pages -= f.pages;
  }
  [Symbol.iterator]() {
    return this.a.values();
  }
  /** takes folios from the old end until at least this many pages have been looked at */
  take(pages: number) {
    const out: Folio[] = [];
    for (const f of this.a) {
      if (pages <= 0) break;
      out.push(f);
      pages -= f.pages;
    }
    out.forEach((f) => this.remove(f));
    return out;
  }
}

export class TwoLists {
  active = new List();
  inactive = new List();
  /** the sizes the kernel goes by: the group's counters as they were when last brought up to date */
  believed = { active: 0, inactive: 0 };
  refaulted = 0; // pages
  private cache = new Map<string, Folio>();
  private shadows = new Map<string, Shadow>();
  private age = 0; // nonresident_age
  private activations = 0;
  private activationsSeen = 0;
  private limit: number;
  private fresh: boolean;

  constructor(limitMb: number, fresh: boolean) {
    this.limit = (limitMb - 2) * MB; // the group's other memory took about 2 MB of the limit in every run
    this.fresh = fresh;
  }
  refresh() {
    this.believed = { active: this.active.pages, inactive: this.inactive.pages };
  }
  /** Both lists from the next page to go up to the last one safe, neighbours of the same kind joined. */
  order(): Run[] {
    const out: Run[] = [];
    for (const list of [this.inactive, this.active])
      for (const f of list) {
        const last = out.at(-1);
        const hot = f.file === "hot";
        if (last && last.hot === hot && last.active === f.active) last.mb += f.pages / MB;
        else out.push({ hot, active: f.active, mb: f.pages / MB });
      }
    return out;
  }
  cached(file: string, mb: number) {
    let pages = 0;
    for (let n = start(mb); n < start(mb + 1); n++) if (this.cache.has(file + n)) pages += pagesOf(n);
    return pages / MB;
  }

  readMb(file: string, mb: number) {
    for (let n = start(mb); n < start(mb + 1); n++) {
      this.load(file, n);
      this.load(file, n + 1); // readahead
      this.use(this.cache.get(file + n)!);
    }
  }
  /** folio_mark_accessed() */
  private use(f: Folio) {
    if (!f.referenced) f.referenced = true;
    else if (!f.active) {
      this.inactive.remove(f);
      f.active = true;
      f.referenced = false;
      this.active.push(f);
      this.age += f.pages;
    }
  }
  private load(file: string, n: number) {
    const key = file + n;
    if (this.cache.has(key)) return;
    const f: Folio = { file, n, pages: pagesOf(n), referenced: false, active: false };
    while (this.active.pages + this.inactive.pages + f.pages > this.limit) this.reclaim(f.pages);
    const evictedAt = this.shadows.get(key);
    if (evictedAt !== undefined) {
      // workingset_refault(): would it have stayed if the active list had left it the room?
      this.refaulted += f.pages;
      this.shadows.delete(key);
      if (this.age - evictedAt <= this.active.pages) {
        f.active = true;
        this.age += f.pages;
        this.activations++;
      }
    }
    this.cache.set(key, f);
    (f.active ? this.active : this.inactive).push(f);
  }

  /** try_to_free_mem_cgroup_pages() */
  private reclaim(pages: number) {
    const wanted = Math.max(pages, WANTED);
    let got = 0;
    for (let priority = 12; priority >= 0 && got < wanted; priority--) {
      if (this.fresh) this.refresh();
      // inactive_is_low() for less than 1 GiB; or a page that came back went straight to the active list
      const demote = this.believed.inactive < this.believed.active || this.activations !== this.activationsSeen;
      let i = this.inactive.pages >> priority;
      let a = this.active.pages >> priority;
      while (i > 0) {
        for (const f of this.inactive.take(Math.min(i, WANTED))) {
          this.cache.delete(f.file + f.n);
          this.age += f.pages;
          this.shadows.set(f.file + f.n, this.age);
          got += f.pages;
        }
        i -= WANTED;
        if (a > 0 && demote)
          for (const f of this.active.take(Math.min(a, WANTED))) {
            f.active = false;
            this.inactive.push(f);
          }
        a -= WANTED;
        if (got >= wanted) break;
      }
    }
    this.activationsSeen = this.activations;
  }
}

export interface Setup {
  hot: number;
  limit: number;
  scan: number;
  step: number;
}
export const SETUP: Setup = { hot: 48, limit: 128, scan: 256, step: 8 };
export interface Look {
  at: number;
  /** cached[mb]: how much of that MB of the hot file is in memory, 0 to 1 */
  cached: number[];
  order: Run[];
  active: number;
  inactive: number;
  believed: { active: number; inactive: number };
}
export interface Board {
  /** one look every `step` MB of the scan, after any read of the hot file at that point */
  looks: Look[];
  /** MB of the hot file that had to come from the disk a second time, for each read of it */
  missed: number[];
}

/** The hot file is read at these points of the scan, in MB. `refresh`: where the counters are brought up to date, or "always". */
export function play(reads: number[], refresh: number[] | "always" = "always", s: Setup = SETUP): Board {
  const m = new TwoLists(s.limit, refresh === "always");
  const b: Board = { looks: [], missed: [] };
  for (let at = 0; at <= s.scan; at++) {
    for (const r of reads)
      if (r === at) {
        const before = m.refaulted;
        for (let mb = 0; mb < s.hot; mb++) m.readMb("hot", mb);
        b.missed.push((m.refaulted - before) / MB);
      }
    if (refresh !== "always" && refresh.includes(at)) m.refresh();
    if (at % s.step === 0)
      b.looks.push({
        at,
        cached: Array.from({ length: s.hot }, (_, mb) => m.cached("hot", mb)),
        order: m.order(),
        active: m.active.pages / MB,
        inactive: m.inactive.pages / MB,
        believed: { active: m.believed.active / MB, inactive: m.believed.inactive / MB },
      });
    if (at < s.scan) m.readMb("scan", at);
  }
  return b;
}
export const share = (cached: number[]) => cached.reduce((a, x) => a + x, 0) / cached.length;
