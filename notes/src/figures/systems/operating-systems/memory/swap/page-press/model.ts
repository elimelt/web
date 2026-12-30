// What zram and zswap do with one page: LZ4 as the kernel runs it on 4,096
// bytes (lib/lz4/lz4_compress.c, table of 16-bit positions, acceleration 1),
// then the slot sizes of zsmalloc. No DOM here.

export const PAGE = 4096;

/** A stretch of the page: bytes written out, or bytes copied from `from`. */
export interface Piece {
  at: number;
  length: number;
  from?: number;
}

export interface Packed {
  /** Bytes LZ4 needs for the page. */
  size: number;
  pieces: Piece[];
}

const MIN = 4;
const LAST = 5;
const MFLIMIT = 12;
const HASH_LOG = 13;

const word = (p: Uint8Array, i: number): number => p[i] | (p[i + 1] << 8) | (p[i + 2] << 16) | (p[i + 3] << 24);
const hash = (p: Uint8Array, i: number): number => Math.imul(word(p, i), 2654435761) >>> (32 - HASH_LOG);
/** Extra length bytes for a count that has `room` in the token. */
const more = (n: number): number => (n < 15 ? 0 : Math.floor((n - 15) / 255) + 1);

export function press(page: Uint8Array): Packed {
  const end = page.length;
  const table = new Uint16Array(1 << HASH_LOG);
  const pieces: Piece[] = [];
  const limit = end - MFLIMIT;
  let size = 0;
  let anchor = 0;
  let at = 0;

  const literals = (to: number) => {
    if (to > anchor) pieces.push({ at: anchor, length: to - anchor });
    size += 1 + more(to - anchor) + to - anchor;
  };
  const copy = (from: number) => {
    let n = MIN;
    while (at + n < end - LAST && page[at + n] === page[from + n]) n++;
    pieces.push({ at, length: n, from });
    size += 2 + more(n - MIN);
    at += n;
    anchor = at;
  };

  table[hash(page, 0)] = 0;
  at = 1;
  let next = hash(page, at);
  search: while (true) {
    // Look for four bytes seen before, in longer steps the longer it takes.
    let from: number;
    let ahead = at;
    let step = 1;
    let tries = 1 << 6;
    do {
      const h = next;
      at = ahead;
      ahead += step;
      step = tries++ >> 6;
      if (ahead > limit) break search;
      from = table[h];
      next = hash(page, ahead);
      table[h] = at;
    } while (word(page, from) !== word(page, at));
    while (at > anchor && from > 0 && page[at - 1] === page[from - 1]) at--, from--;
    literals(at);
    copy(from);
    while (at <= limit) {
      table[hash(page, at - 2)] = at - 2;
      const h = hash(page, at);
      from = table[h];
      table[h] = at;
      if (word(page, from) !== word(page, at)) break;
      size += 1; // a token with no literals
      copy(from);
    }
    if (at > limit) break;
    next = hash(page, ++at);
  }
  literals(end);
  return { size, pieces };
}

/** Puts the page together again, to check the pieces. */
export function unpress(page: Uint8Array, pieces: Piece[]): Uint8Array {
  const out = new Uint8Array(page.length);
  for (const { at, length, from } of pieces) for (let i = 0; i < length; i++) out[at + i] = from === undefined ? page[at + i] : out[from + i];
  return out;
}

export interface Slot {
  size: number;
  /** Slots of this size lie end to end across this many pages. */
  pages: number;
  slots: number;
}

const HANDLE = 8;
const CHAIN = 8;

/** The slot sizes of zsmalloc, as zs_create_pool() makes them. */
export const SLOTS: Slot[] = (() => {
  const all: Slot[] = [];
  for (let size = PAGE; size >= 32; size -= 16) {
    let pages = 1;
    let waste = PAGE % size;
    if (Math.log2(size) % 1) for (let n = 2; n <= CHAIN; n++) if ((n * PAGE) % size < waste) (pages = n), (waste = (n * PAGE) % size);
    const slots = Math.floor((pages * PAGE) / size);
    const last = all.at(-1);
    if (!last || last.pages !== pages || last.slots !== slots) all.push({ size, pages, slots });
  }
  return all;
})();

/** Memory a stored page takes, once its neighbours fill the other slots. */
export function slotFor(size: number): Slot {
  const need = size + HANDLE;
  return SLOTS.findLast((s) => s.size >= need) ?? SLOTS[0];
}

/** zram and zswap keep a page as it is when its slot would be a whole page. */
export const taken = (size: number): number => {
  const s = slotFor(size);
  return s.slots === s.pages ? PAGE : (s.pages * PAGE) / s.slots;
};

/** What is stored for a page: null when all its words are the same. */
export function store(page: Uint8Array): Packed | null {
  if (page.every((b, i) => b === page[i % 8])) return null;
  return press(page);
}
