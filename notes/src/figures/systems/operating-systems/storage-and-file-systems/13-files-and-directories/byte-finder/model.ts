// Where a byte of a 1 GiB file is found by three kinds of index, and how much
// room each index takes: FAT's chain, ext2's pointer tree, ext4's extents.
// Blocks are 4 KiB. Index blocks are counted as if packed full.

export const BLOCK = 4096;
export const BLOCKS = 2 ** 18;
export const SIZE = BLOCK * BLOCKS;

const DIRECT = 12;
export const POINTERS = BLOCK / 4;
/** A 12-byte header, then 12-byte entries. */
export const EXTENTS = Math.floor((BLOCK - 12) / 12);
const IN_INODE = 4;
/** An initialized extent's length is at most 2^15 blocks. */
export const LONGEST = 2 ** 15;

export type Layout = "run" | "scattered";

/** One place the search looks: what it is, and which entry it uses. */
export interface Stop {
  what: string;
  entry: string;
  /** True when it is a block of the index that has to be read. */
  read?: boolean;
}

export interface Way {
  stops: Stop[];
  /** Index blocks for the whole file, beside the inode or the directory entry. */
  index: number;
  /** Index blocks read on the way to this byte; for a scattered chain, the most it can take. */
  reads: number;
}

const n = (x: number): string => x.toLocaleString("en-US");

export function chain(b: number, layout: Layout): Way {
  const links = b === 0 ? "no links to follow" : b === 1 ? "1 link to follow" : `${n(b)} links to follow`;
  return {
    stops: [{ what: "directory entry", entry: "first cluster" }, { what: "the FAT", entry: links }],
    index: BLOCKS / POINTERS,
    // Each link read is one entry of the table. In one run they are neighbours, 1,024 to a block.
    reads: layout === "run" ? Math.ceil(b / POINTERS) : b,
  };
}

export function pointers(b: number): Way {
  let index = 0;
  for (let left = BLOCKS - DIRECT, reach = 1; left > 0; reach *= POINTERS) {
    // The tree of this depth covers reach pointer blocks at its lowest level.
    let level = Math.min(Math.ceil(left / POINTERS), reach);
    left -= level * POINTERS;
    while (level > 1) {
      index += level;
      level = Math.ceil(level / POINTERS);
    }
    index += 1;
  }
  const stops: Stop[] = [];
  if (b < DIRECT) stops.push({ what: "inode", entry: `pointer ${b}` });
  else if (b < DIRECT + POINTERS) stops.push({ what: "inode", entry: "single pointer" }, { what: "pointer block", entry: `entry ${n(b - DIRECT)}`, read: true });
  else {
    const at = b - DIRECT - POINTERS;
    stops.push(
      { what: "inode", entry: "double pointer" },
      { what: "pointer block", entry: `entry ${n(Math.floor(at / POINTERS))}`, read: true },
      { what: "pointer block", entry: `entry ${n(at % POINTERS)}`, read: true },
    );
  }
  return { stops, index, reads: stops.length - 1 };
}

export function extents(b: number, layout: Layout): Way {
  const length = layout === "run" ? LONGEST : 1;
  const levels = [BLOCKS / length];
  while (levels.at(-1)! > IN_INODE) levels.push(Math.ceil(levels.at(-1)! / EXTENTS));
  const stops: Stop[] = [];
  let at = Math.floor(b / length);
  const first = at * length;
  const span = length > 1 ? `extent for ${n(first)} to ${n(first + length - 1)}` : `extent for ${n(b)} alone`;
  for (let l = 0; l < levels.length; l++) {
    const root = l === levels.length - 1;
    const entry = root ? at : at % EXTENTS;
    stops.unshift({ what: root ? "inode" : "extent block", entry: l === 0 ? span : `entry ${entry}`, ...(root ? {} : { read: true }) });
    at = Math.floor(at / EXTENTS);
  }
  return { stops, index: levels.slice(1).reduce((a, x) => a + x, 0), reads: stops.length - 1 };
}

/** Reads a byte offset as people type it; null when it isn't one in the file. */
export function parse(text: string): number | null {
  const t = text.replace(/[\s,_.]/g, "");
  if (!/^\d{1,12}$/.test(t)) return null;
  const v = Number(t);
  return v < SIZE ? v : null;
}
