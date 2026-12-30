// The 1 MiB volume the page walks, rebuilt from its non-zero bytes, and the
// few ext4 structures needed to read it: superblock, group descriptor, inode,
// extent, directory entry. Numbers on disk are little-endian.

import disk from "./disk.json" with { type: "json" };

export const BLOCK = 4096;
export const BLOCKS = disk.size / BLOCK;
export const INODE = 256;

const image = new Uint8Array(disk.size);
for (const [at, hex, times] of disk.runs as [number, string, number][]) {
  for (let i = 0; i < (hex.length / 2) * times; i++) image[at + i] = parseInt(hex.substr((i * 2) % hex.length, 2), 16);
}

export const block = (n: number): Uint8Array => image.subarray(n * BLOCK, (n + 1) * BLOCK);

export function num(b: Uint8Array, at: number, size = 4): number {
  let v = 0;
  for (let i = size - 1; i >= 0; i--) v = v * 256 + b[at + i];
  return v;
}

export interface Entry {
  at: number;
  size: number;
  inode: number;
  name: string;
}

export function entries(b: Uint8Array): Entry[] {
  const out: Entry[] = [];
  for (let at = 0; at < BLOCK; ) {
    const size = num(b, at + 4, 2);
    if (size < 8) break;
    const inode = num(b, at);
    if (inode) out.push({ at, size: 8 + b[at + 6], inode, name: String.fromCharCode(...b.subarray(at + 8, at + 8 + b[at + 6])) });
    at += size;
  }
  return out;
}

export interface Extent {
  at: number;
  first: number;
  length: number;
  start: number;
}

export interface Inode {
  n: number;
  /** Where the record starts in its block. */
  at: number;
  directory: boolean;
  links: number;
  size: number;
  extents: Extent[];
}

export function inodeAt(b: Uint8Array, at: number, n: number): Inode {
  const extents = Array.from({ length: num(b, at + 42, 2) }, (_, e) => {
    const x = at + 52 + 12 * e;
    return { at: x, first: num(b, x), length: num(b, x + 4, 2), start: num(b, x + 8) };
  });
  return { n, at, directory: b[at + 1] >> 4 === 4, links: num(b, at + 26, 2), size: num(b, at + 4), extents };
}

/** The block of the inode table that holds inode n, as blocks 0 and 1 say. */
export function inodeBlock(n: number): number {
  const perGroup = num(block(0), 1024 + 40);
  const table = num(block(1), Math.floor((n - 1) / perGroup) * 32 + 8);
  return table + Math.floor((((n - 1) % perGroup) * INODE) / BLOCK);
}

export const inode = (n: number): Inode => inodeAt(block(inodeBlock(n)), ((n - 1) * INODE) % BLOCK, n);

export interface Step {
  name: string;
  inode: number;
  /** The first block of what the inode holds. */
  block: number;
}

/** Every step of a path whose directories fit in one block. */
export function walk(path: string): Step[] {
  const steps: Step[] = [{ name: "/", inode: 2, block: inode(2).extents[0].start }];
  for (const name of path.split("/").slice(1)) {
    const found = entries(block(steps.at(-1)!.block)).find((e) => e.name === name);
    if (!found) throw new Error(`no ${name}`);
    steps.push({ name, inode: found.inode, block: inode(found.inode).extents[0].start });
  }
  return steps;
}

/** The reads of a walk that keeps nothing, as walk.py makes them. */
export const readsOf = (steps: Step[]): number[] => [0, 1, ...steps.flatMap((s) => [inodeBlock(s.inode), s.block])];
