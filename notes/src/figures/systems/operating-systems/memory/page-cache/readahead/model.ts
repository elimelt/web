// Linux 7.4's readahead for read(), rewritten from mm/readahead.c and mm/filemap.c. All numbers are 4 KiB blocks.
// model.test.ts holds it against what two kernels did with 2,700 programs of reads.

export type Read = { from: number; to: number };
export type Fetch = {
  /** Which way the kernel came in: the block was missing, or a marked block was read. */
  why: "miss" | "mark";
  start: number;
  size: number;
  /** The block that will start the next fetch when it is read, or -1. */
  mark: number;
};
export type Step = { read: Read; fetches: Fetch[]; missing: number[] };

type Folio = { index: number; pages: number; mark: boolean };
const NONE = -1;
const FAR = 2 ** 40;

const powerUp = (n: number) => 2 ** Math.ceil(Math.log2(n));
const down = (n: number, to: number) => n - (n % to);
const log2 = (n: number) => Math.floor(Math.log2(n));

/** The first window, from the size of the read. */
export function firstWindow(asked: number, max: number): number {
  const n = powerUp(asked);
  return n <= max / 32 ? n * 4 : n <= max / 4 ? n * 2 : max;
}

/** The window after one of `size`. */
export function nextWindow(size: number, max: number): number {
  return size < max / 16 ? 4 * size : size <= max / 2 ? 2 * size : max;
}

export class File {
  readonly blocks: number;
  readonly max: number;
  readonly eofMark: boolean;
  /** Block to the folio (one or more blocks of memory handled as one) that holds it. */
  readonly cache = new Map<number, Folio>();
  private start = 0;
  private size = 0;
  private ahead = 0;
  private order = 0;
  /** Where the last read ended, in bytes / 4096. The kernel starts with -1 byte. */
  private last = NONE;
  private log: Fetch[] = [];

  /** `eofMark`: Linux 6.18 still marked a block in a window that ends the file. */
  constructor(blocks: number, max = 32, eofMark = false) {
    this.blocks = blocks;
    this.max = max;
    this.eofMark = eofMark;
  }

  read(from: number, to: number): Step {
    this.log = [];
    const end = Math.min(to, this.blocks - 1) + 1;
    const missing: number[] = [];
    for (let i = from; i < end; i++) if (!this.cache.has(i)) missing.push(i);
    for (let at = from; at < end; ) {
      if (!this.cache.has(at)) this.miss(at, end - at);
      // The kernel takes folios in a row until one carries the mark.
      let folio = this.cache.get(at)!;
      for (let n = 1; n < 31 && !folio.mark; n++) {
        const next = this.cache.get(folio.index + folio.pages);
        if (!next || next.index >= end) break;
        folio = next;
      }
      if (folio.mark) this.marked(folio, end - folio.index);
      at = folio.index + folio.pages;
    }
    this.last = end;
    return { read: { from, to: end - 1 }, fetches: this.log, missing };
  }

  /** page_cache_sync_ra: the program wants `asked` blocks from `at`, and the first isn't there. */
  private miss(at: number, asked: number) {
    const max = Math.max(this.max, asked);
    const before = this.last === NONE ? FAR : this.last;
    const step = at - before;
    if (at === 0 || step === 0 || step === 1) {
      this.start = at;
      this.size = firstWindow(asked, max);
      this.ahead = this.size > asked ? this.size - asked : this.size >> 1;
    } else {
      // How many blocks just before this one are cached?
      const hole = this.scan(at - 1, -1, max);
      let run = at - 1 - hole;
      if (run <= asked) {
        this.fetch("miss", at, asked, 0);
        return;
      }
      if (hole < 0) run *= 2;
      this.start = at;
      this.size = Math.min(run + asked, max);
      this.ahead = 1;
    }
    this.order = 0;
    this.window("miss");
  }

  /** page_cache_async_ra: the program has reached the marked block. */
  private marked(folio: Folio, asked: number) {
    folio.mark = false;
    const max = Math.max(this.max, asked);
    if (folio.index === down(this.start + this.size - this.ahead, folio.pages)) {
      this.start += this.size;
      this.size = Math.max(this.size, nextWindow(this.size, max));
    } else {
      const hole = this.scan(folio.index + 1, 1, max);
      if (hole - folio.index > max) return;
      this.start = hole;
      this.size = nextWindow(hole - folio.index + asked, max);
    }
    // Larger folios each time, and a window that ends where such a folio can.
    this.order += 2;
    const align = 2 ** Math.min(this.order, log2(max & -max));
    const end = this.start + this.size;
    if (down(end, align) > this.start) this.size = down(end, align) - this.start;
    this.ahead = this.size;
    this.window("mark");
  }

  /** page_cache_ra_order: put empty folios in the cache for the window and ask the disk for them. */
  private window(why: Fetch["why"]) {
    const { start, size } = this;
    const atEnd = start + size >= this.blocks;
    const end = Math.min(start + size, this.blocks);
    const mark = atEnd && !this.eofMark ? FAR : start + size - this.ahead;
    const order = Math.min(this.order, log2(size), 9);
    this.order = order;
    let i = start;
    while (i < end) {
      let k = order;
      if (i % 2 ** k) k = log2(i & -i);
      while (k > 0 && i + 2 ** k > end) k--;
      if (this.taken(i, 2 ** k)) break;
      this.add(i, 2 ** k, i === down(mark, 2 ** k));
      i += 2 ** k;
    }
    if (i > start) this.note(why, start, i);
    // Something was there already: the older code fills the gaps, with single blocks.
    if (i < end) this.fetch(why, i, start + size - i, this.ahead);
  }

  /** do_page_cache_ra: `n` single blocks from `at`, skipping what is there. */
  private fetch(why: Fetch["why"], at: number, n: number, ahead: number) {
    const end = Math.min(at + n, this.blocks);
    let from = NONE;
    for (let i = at; i <= end; i++) {
      if (i < end && !this.cache.has(i)) {
        if (from === NONE) from = i;
        this.add(i, 1, ahead > 0 && i === at + n - ahead);
      } else if (from !== NONE) {
        this.note(why, from, i);
        from = NONE;
      }
    }
  }

  /**
   * page_cache_prev_miss and page_cache_next_miss: the first block that isn't cached, looking one way from `at`.
   * The cache is a tree with 64 blocks to a leaf. When the walk starts inside a folio of several blocks, it moves to the
   * folio's first slot but goes on counting from `at`, and only a new leaf brings slot and count together again. So the
   * answer can be off by a few blocks, in Linux 6.18 and 7.4 alike.
   */
  private scan(at: number, way: 1 | -1, max: number): number {
    let count = at;
    let slot = this.cache.get(at)?.index ?? at;
    for (let n = max; n > 0; n--) {
      if (!this.cache.has(slot)) return count;
      count += way;
      const edge = slot & 63;
      if (edge !== (way > 0 ? 63 : 0)) slot += way;
      else if (edge !== (count & 63)) slot = (slot - edge + way * 64) + (count & 63);
    }
    return count;
  }

  private taken(index: number, pages: number): boolean {
    for (let i = index; i < index + pages; i++) if (this.cache.has(i)) return true;
    return false;
  }

  private add(index: number, pages: number, mark: boolean) {
    const folio = { index, pages, mark };
    for (let i = index; i < index + pages; i++) this.cache.set(i, folio);
  }

  private note(why: Fetch["why"], start: number, end: number) {
    let mark = NONE;
    for (let i = start; i < end; i++) if (this.cache.get(i)?.mark) mark = this.cache.get(i)!.index;
    this.log.push({ why, start, size: end - start, mark });
  }
}

/** "0 1 4-7" as reads, or the first piece that isn't one. */
export function parse(text: string, blocks: number): { reads: Read[]; wrong?: string } {
  const reads: Read[] = [];
  for (const piece of text.trim().split(/[\s,]+/).filter(Boolean)) {
    const m = /^(\d{1,6})(?:-(\d{1,6}))?$/.exec(piece);
    const from = m ? Number(m[1]) : NONE;
    const to = m && m[2] !== undefined ? Number(m[2]) : from;
    if (!m || to < from || to >= blocks) return { reads, wrong: piece };
    reads.push({ from, to });
  }
  return { reads };
}

export function run(reads: Read[], blocks: number, max = 32, eofMark = false): Step[] {
  const file = new File(blocks, max, eofMark);
  return reads.map((r) => file.read(r.from, r.to));
}
