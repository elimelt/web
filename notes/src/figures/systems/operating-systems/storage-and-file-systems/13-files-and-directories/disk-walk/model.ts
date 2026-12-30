// What the reader has read so far, what that has told them, and what the
// block on show holds.

import { BLOCK, BLOCKS, INODE, block, entries, inodeAt, inodeBlock, num, readsOf, walk, type Extent } from "./disk.ts";

export const PATH = "/home/ada/notes.txt";
export const STEPS = walk(PATH);
export const TABLE = inodeBlock(2);
export const FEWEST = readsOf(STEPS).length;
export const FEWEST_KEPT = new Set(readsOf(STEPS)).size;

/** Text in which inode and block numbers stay recognizable. */
export type Words = (string | { inode: number } | { block: number; to?: number })[];

export interface Row {
  at: number;
  hex: number[];
  /** Bytes from..to of hex are an inode number or a block number. */
  marks: { from: number; to: number; is: "inode" | "block" }[];
  more?: string;
  says: Words;
  /** The rows the walk needs at some point. */
  key?: boolean;
}

export interface View {
  title: string;
  rows: Row[];
}

const bytes = (b: Uint8Array, at: number, n: number): number[] => [...b.subarray(at, at + n)];
const mark = (is: "inode" | "block", from = 0) => [{ from, to: from + 4, is }];

const superblock = (b: Uint8Array): View => ({
  title: "the superblock: sizes that hold for the whole disk",
  rows: [
    { at: 1028, hex: bytes(b, 1028, 4), marks: [], says: [`${num(b, 1028)} blocks`] },
    { at: 1048, hex: bytes(b, 1048, 4), marks: [], says: [`each of 1,024 × 2² = ${(1024 << num(b, 1048)).toLocaleString("en-US")} bytes`] },
    { at: 1064, hex: bytes(b, 1064, 4), marks: [], says: [`${num(b, 1064)} inodes in each group`] },
    { at: 1112, hex: bytes(b, 1112, 2), marks: [], says: [`${num(b, 1112, 2)} bytes for one inode`] },
  ],
});

const groups = (b: Uint8Array): View => ({
  title: "the group table: where each group keeps its parts",
  rows: [
    { at: 0, hex: bytes(b, 0, 4), marks: mark("block"), says: ["map of used blocks: ", { block: num(b, 0) }] },
    { at: 4, hex: bytes(b, 4, 4), marks: mark("block"), says: ["map of used inodes: ", { block: num(b, 4) }] },
    { at: 8, hex: bytes(b, 8, 4), marks: mark("block"), says: ["inode table starts at ", { block: num(b, 8) }], key: true },
    { at: 12, hex: bytes(b, 12, 2), marks: [], says: [`${num(b, 12, 2)} blocks free`] },
    { at: 14, hex: bytes(b, 14, 2), marks: [], says: [`${num(b, 14, 2)} inodes free`] },
  ],
});

const run = (e: Extent): Words[number] => (e.length > 1 ? { block: e.start, to: e.start + e.length - 1 } : { block: e.start });

function table(b: Uint8Array, first: number): View {
  const rows: Row[] = [];
  for (let at = 0; at < BLOCK; at += INODE) {
    if (!num(b, at, 2)) continue;
    const x = inodeAt(b, at, first + at / INODE);
    const what = x.directory ? "directory" : `file of ${x.size.toLocaleString("en-US")} bytes`;
    x.extents.forEach((e, i) =>
      rows.push({
        at: e.at,
        hex: bytes(b, e.at, 12),
        marks: mark("block", 8),
        says: i ? ["then ", run(e)] : [{ inode: x.n }, `, ${what}: `, run(e)],
        key: true,
      }),
    );
  }
  return { title: `the inode table: inodes ${first} to ${first + BLOCK / INODE - 1}, ${INODE} bytes each`, rows };
}

const directory = (b: Uint8Array): View => ({
  title: "a directory",
  rows: entries(b).map((e) => ({ at: e.at, hex: bytes(b, e.at, e.size), marks: mark("inode"), says: [`${e.name} is `, { inode: e.inode }], key: !e.name.startsWith(".") })),
});

function bitmap(b: Uint8Array, what: "blocks" | "inodes"): View {
  const first = what === "inodes" ? 1 : 0;
  const total = what === "inodes" ? 32 : BLOCKS;
  let used = 0;
  while (used < total && (b[used >> 3] >> (used & 7)) & 1) used++;
  return {
    title: `the map of used ${what}, one bit for each`,
    rows: [
      { at: 0, hex: bytes(b, 0, Math.ceil(used / 8)), marks: [], says: [`${what} ${first} to ${used - 1 + first} are in use`] },
      { at: Math.ceil(used / 8), hex: bytes(b, Math.ceil(used / 8), 2), marks: [], more: "…", says: [`${what} ${used + first} to ${total - 1 + first} are free`] },
    ],
  };
}

export function view(n: number): View {
  if (n >= BLOCKS) return { title: `past the end: this disk has blocks 0 to ${BLOCKS - 1}`, rows: [] };
  const b = block(n);
  if (n === 0) return superblock(b);
  if (n === 1) return groups(b);
  if (n === num(block(1), 0)) return bitmap(b, "blocks");
  if (n === num(block(1), 4)) return bitmap(b, "inodes");
  if (n === TABLE) return table(b, 1);
  if (n === TABLE + 1) return { title: "the rest of the inode table", rows: [{ at: 0, hex: bytes(b, 0, 8), marks: [], more: "…", says: ["inodes 17 to 32: none in use"] }] };
  if (b[0] === 0x7a) return { title: "part of some large file", rows: [{ at: 0, hex: bytes(b, 0, 8), marks: [], more: "…", says: ["only the letter z"] }] };
  if (n === STEPS.at(-1)!.block) {
    const end = b.indexOf(10) + 1;
    return { title: "a file’s contents", rows: [{ at: 0, hex: bytes(b, 0, 16), marks: [], more: "…", says: [String.fromCharCode(...b.subarray(0, end - 1))], key: true }] };
  }
  const list = entries(b);
  if (list.length) return directory(b);
  // Only the first of the blocks set aside for lost+found has entries.
  if (num(b, 4, 2)) return { title: "an empty block of a directory", rows: [{ at: 0, hex: bytes(b, 0, 8), marks: [], more: "…", says: ["one empty entry, 4,096 bytes long"] }] };
  return { title: "a free block", rows: [{ at: 0, hex: bytes(b, 0, 8), marks: [], more: "…", says: ["zeros"] }] };
}

export interface Known {
  /** For each step of the path: is its inode number, and its block, known yet? */
  inode: boolean[];
  block: boolean[];
  found: boolean;
}

/** Follows the reads. The inode table answers only for an inode the reader already has. */
export function known(reads: number[]): Known {
  const k: Known = { inode: STEPS.map((_, i) => i === 0), block: STEPS.map(() => false), found: false };
  let tableRead = false;
  for (const n of reads) {
    if (n === TABLE) tableRead = true;
    STEPS.forEach((s, i) => {
      if (!k.inode[i]) return;
      // Going straight on from memory of the table counts as knowing.
      if (n === TABLE || (tableRead && n === s.block)) k.block[i] = true;
      if (n === s.block && k.block[i]) {
        if (i + 1 < STEPS.length) k.inode[i + 1] = true;
        else k.found = true;
      }
    });
  }
  return k;
}

const TIMES = ["never", "once", "twice", "three times", "four times", "five times"];

/** What to say about the last read. Nothing, when it was on the path and the block speaks for itself. */
export function remark(reads: number[]): Words {
  const last = reads.at(-1)!;
  const k = known(reads);
  const end = STEPS.at(-1)!;
  if (k.found && last === end.block) {
    const kept = !reads.some((n, i) => reads.indexOf(n) < i);
    const table = reads.filter((n) => n === TABLE).length;
    if (reads.length === FEWEST_KEPT && kept) return [`Found, in ${FEWEST_KEPT} reads. Block ${TABLE} was kept in memory after its first read.`];
    if (reads.length === FEWEST && new Set(reads).size === FEWEST_KEPT) return [`Found, in ${FEWEST} reads. Block ${TABLE} was read ${TIMES[table] ?? `${table} times`}.`];
    return [`Found, in ${reads.length} reads. ${FEWEST} are enough if nothing is kept between them, and ${FEWEST_KEPT} if the inode table is kept.`];
  }
  if (last === end.block) return ["This is the line of notes.txt, but the blocks read so far do not lead here from the root."];
  if (reads.length === 1) return ["Block 1 comes next. It gives the start of the inode table."];

  const at = k.inode.lastIndexOf(true);
  const here = STEPS[at];
  const next: Words = !reads.includes(1)
    ? ["Block 1 gives the start of the inode table."]
    : k.block[at]
      ? ["The contents of ", { inode: here.inode }, " are in ", { block: here.block }, "."]
      : ["The next step needs ", { inode: here.inode }, ". Inodes 1 to 16 are in the first block of the inode table."];
  if (STEPS.some((s, i) => i > 0 && k.inode[i] && s.inode === last)) return [`${last} is the number of an inode, not of a block. `, ...next];
  if (last === 1 || last === TABLE || STEPS.some((s, i) => s.block === last && k.block[i])) return [];
  if (STEPS.some((s) => s.block === last)) return ["The blocks read so far do not lead to this block from the root. ", ...next];
  return ["This path doesn’t need this block. ", ...next];
}
