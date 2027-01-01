// One appended block on an ext4 without a journal: five blocks change, and
// each of the 32 combinations was put on a disk, checked and read back.
import data from "../power-cut/cuts.json" with { type: "json" };

export const PIECES = [
  ["text", "The new text", "block 15360"],
  ["inodes", "The inode: size, and where the text is", "block 41"],
  ["block bitmap", "The bitmap: 15360 is taken", "block 9"],
  ["group descriptors", "The group’s count of free blocks", "block 1"],
  ["superblock", "The disk’s count of free blocks", "block 0"],
] as const;

const run = data.runs["append-nojournal"] as { w?: string; o?: string }[];
const writes = run.filter((r) => r.w);
const all = writes.at(-1)!.o!;

export interface Result { config: string; fsck: string[] }

/** `landed` says for each of PIECES whether it reached the disk. */
export function result(landed: boolean[]): Result {
  const which = writes.reduce((n, r, bit) => n + (landed[PIECES.findIndex((p) => p[0] === r.w)] ? 1 << bit : 0), 0);
  const s = data.states[all.charCodeAt(which) - 97] as { config: string; fsck: string | string[] };
  return { config: s.config, fsck: s.fsck === "clean" ? [] : (s.fsck as string[]) };
}
