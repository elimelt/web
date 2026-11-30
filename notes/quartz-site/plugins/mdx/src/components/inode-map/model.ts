// How an inode finds the blocks of a file, in the two schemes ext4 supports.
//
// Block map (ext2, ext3, and ext4 files without the extents flag): the inode's
// 60-byte i_block field holds 15 four-byte block numbers. Slots 0 to 11 point
// at data blocks; slot 12 at an indirect block of B/4 pointers; slot 13 at a
// double-indirect block; slot 14 at a triple-indirect block
// (docs.kernel.org/filesystems/ext4/blockmap.html).
//
// Extents (ext4): i_block holds a 12-byte header and up to four 12-byte
// entries. Each leaf entry maps a run of up to 32,768 contiguous blocks; when a
// file has more runs than fit, the entries move into tree blocks, each holding
// (B - 12) / 12 entries (docs.kernel.org/filesystems/ext4/ifork.html).
//
// Nothing here touches the DOM, so the tests and the build run it in Node.

export const DIRECT = 12;
export const EXTENT_MAX_LEN = 32768;
export const EXTENTS_IN_INODE = 4;

export type Level = 0 | 1 | 2 | 3;

export interface BlockPath {
  /** Logical block number within the file. */
  logical: number;
  /** Byte within that block. */
  within: number;
  /** 0 = direct, 1 = single, 2 = double, 3 = triple indirect. */
  level: Level;
  /** The i_block slot used (0 to 14). */
  slot: number;
  /** The entry taken in each indirect block, outermost first. */
  entries: number[];
}

export const pointersPerBlock = (blockSize: number): number => blockSize / 4;

/** Number of logical blocks the 15-slot map can address. */
export function blockMapCapacity(blockSize: number): number {
  const p = pointersPerBlock(blockSize);
  return DIRECT + p + p * p + p * p * p;
}

/** First logical block reached through each slot kind: direct, single, double, triple. */
export function levelStarts(blockSize: number): number[] {
  const p = pointersPerBlock(blockSize);
  return [0, DIRECT, DIRECT + p, DIRECT + p + p * p];
}

/** The path from the inode to the block holding byte `offset`. */
export function blockPath(offset: number, blockSize: number): BlockPath {
  if (!Number.isFinite(offset) || offset < 0) throw new RangeError("offset must be a non-negative number");
  const p = pointersPerBlock(blockSize);
  const logical = Math.floor(offset / blockSize);
  const within = offset - logical * blockSize;
  if (logical >= blockMapCapacity(blockSize)) throw new RangeError("offset beyond the block map's reach");
  if (logical < DIRECT) return { logical, within, level: 0, slot: logical, entries: [] };
  let rest = logical - DIRECT;
  for (let level = 1 as Level; level <= 3; level = (level + 1) as Level) {
    const span = p ** level;
    if (rest < span) {
      const entries: number[] = [];
      for (let k = level - 1; k >= 0; k--) {
        const unit = p ** k;
        entries.push(Math.floor(rest / unit));
        rest %= unit;
      }
      return { logical, within, level, slot: DIRECT + level - 1, entries };
    }
    rest -= span;
  }
  throw new RangeError("unreachable");
}

/**
 * Indirect blocks a fully written (no holes) file of `blocks` data blocks
 * needs under the block map.
 */
export function blockMapMetaBlocks(blocks: number, blockSize: number): number {
  const p = pointersPerBlock(blockSize);
  let rest = Math.max(0, blocks - DIRECT);
  let total = 0;
  for (let level = 1; level <= 3 && rest > 0; level++) {
    const here = Math.min(rest, p ** level);
    // the block at the top of this subtree (k = level), then one pointer block
    // per p^k data blocks at each level below it
    for (let k = level; k >= 1; k--) total += Math.ceil(here / p ** k);
    rest -= here;
  }
  return total;
}

export interface ExtentTree {
  /** Tree depth: 0 when every extent fits in the inode. */
  depth: number;
  /** Tree blocks outside the inode (index and leaf blocks). */
  blocks: number;
  /** Leaf blocks among them. */
  leaves: number;
}

export const extentsPerBlock = (blockSize: number): number => Math.floor((blockSize - 12) / 12);

/**
 * Shape of the extent tree holding `extents` entries when they were appended
 * in file order, so every tree block but the last at each level is full.
 */
export function extentTree(extents: number, blockSize: number): ExtentTree {
  if (extents <= EXTENTS_IN_INODE) return { depth: 0, blocks: 0, leaves: 0 };
  const per = extentsPerBlock(blockSize);
  const leaves = Math.ceil(extents / per);
  let nodes = leaves;
  let blocks = leaves;
  let depth = 1;
  while (nodes > EXTENTS_IN_INODE) {
    nodes = Math.ceil(nodes / per);
    blocks += nodes;
    depth++;
  }
  return { depth, blocks, leaves };
}

/** Fewest extents a file of `blocks` blocks can have: one per 32,768 contiguous blocks. */
export const minExtents = (blocks: number): number => Math.max(1, Math.ceil(blocks / EXTENT_MAX_LEN));

/** Tree blocks a lookup reads before the data block: one per level below the inode. */
export const extentLookupReads = (tree: ExtentTree): number => tree.depth;

const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

/** 49152 -> "48 KiB"; keeps up to three significant figures. */
export function bytes(n: number): string {
  let i = 0;
  let v = n;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  const s = i === 0 ? String(v) : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  return `${s.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1")} ${UNITS[i]}`;
}

/** Integer with thin grouping commas: 1049612 -> "1,049,612". */
export const int = (n: number): string => Math.round(n).toLocaleString("en-US");
