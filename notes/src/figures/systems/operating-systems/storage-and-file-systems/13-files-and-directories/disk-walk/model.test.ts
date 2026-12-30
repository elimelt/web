import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { BLOCK, BLOCKS, block, inode, readsOf, walk } from "./disk.ts";
import { FEWEST, FEWEST_KEPT, PATH, STEPS, known, remark, view } from "./model.ts";

const folder = new URL("../../../../../../../content/systems/operating-systems/storage-and-file-systems/13-files-and-directories-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder));
const image = gunzipSync(read("disk.img.gz"));
const text = (w: ReturnType<typeof remark>) => w.map((x) => (typeof x === "string" ? x : "inode" in x ? `inode ${x.inode}` : `block ${x.block}`)).join("");

test("the figure holds the disk image, byte for byte", () => {
  assert.equal(image.length, BLOCK * BLOCKS);
  const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
  for (let n = 0; n < BLOCKS; n++) assert.equal(sha(block(n)), sha(image.subarray(n * BLOCK, (n + 1) * BLOCK)), `block ${n}`);
});

test("the walk reads what walk.py read", () => {
  const runs = read("walk.txt").toString().trim().split("\n\n");
  [PATH, "/home/todo.txt"].forEach((path, i) => {
    const steps = walk(path);
    const reads = runs[i].split("\n").flatMap((l) => l.split("->")[0].trim().split(" ").map(Number));
    assert.deepEqual(readsOf(steps), reads);
    const names = [...runs[i].matchAll(/-> (\S+) is inode (\d+)/g)].map((m) => [m[1], Number(m[2])]);
    assert.deepEqual(steps.slice(1).map((s) => [s.name, s.inode]), names);
  });
  assert.equal(FEWEST, 10);
  assert.equal(FEWEST_KEPT, 7);
});

test("the inodes are what debugfs prints", () => {
  // debugfs -R "stat <14>" and "stat <15>"
  assert.deepEqual(inode(14).extents.map((e) => [e.first, e.start, e.start + e.length - 1]), [[0, 10, 17], [8, 19, 33], [23, 36, 86]]);
  assert.deepEqual([inode(14).size, inode(15).size, inode(15).links, inode(2).directory], [300000, 49, 2, true]);
});

test("thirteen blocks hold something other than filler and zeros", () => {
  const some = Array.from({ length: BLOCKS }, (_, n) => n).filter((n) => block(n).some((x) => x && x !== 0x7a));
  assert.deepEqual(some, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 18, 34, 87]);
});

test("what is known follows the order of the reads", () => {
  assert.deepEqual(known([0]).inode, [true, false, false, false]);
  assert.deepEqual(known([0, 1, 34]).block, [true, false, false, false]);
  // The table was read before home's inode number was known, so it isn't filled in unasked.
  assert.deepEqual(known([0, 1, 34, 3]).block, [true, false, false, false]);
  assert.deepEqual(known([0, 1, 34, 3, 8]).block, [true, true, false, false]);
  assert.equal(known([0, 1, 34, 3, 34, 8, 34, 9, 34, 87]).found, true);
  assert.equal(known([0, 1, 34, 3, 8, 9, 87]).found, true);
  assert.equal(known([0, 87]).found, false);
  assert.equal(known([0, 9, 8, 3, 34]).inode[1], false);
});

test("remarks", () => {
  assert.match(text(remark([0, 1, 34, 3, 34, 8, 34, 9, 34, 87])), /in 10 reads\. Block 34 was read four times/);
  assert.match(text(remark([0, 1, 34, 3, 8, 9, 87])), /in 7 reads\. Block 34 was kept/);
  assert.match(text(remark([0, 1, 34, 3, 12])), /^12 is the number of an inode/);
  assert.match(text(remark([0, 87])), /the blocks read so far do not lead here/);
  assert.equal(text(remark([0, 1, 34, 3])), "");
  assert.match(text(remark([0, 3])), /^The blocks read so far do not lead to this block from the root\. Block 1 gives/);
  assert.match(text(remark([0, 1, 34, 3, 200])), /doesn’t need .* inode 12/);
});

test("every block has a view, and its numbers come from its bytes", () => {
  for (let n = 0; n <= BLOCKS; n++) {
    const v = view(n);
    assert.ok(v.title);
    for (const r of v.rows) {
      const shown = r.says.filter((w) => typeof w !== "string");
      for (const m of r.marks) {
        const value = r.hex.slice(m.from, m.to).reduceRight((a, x) => a * 256 + x, 0);
        assert.ok(shown.some((w) => ("inode" in w ? w.inode : w.block) === value), `block ${n} at ${r.at}`);
      }
    }
  }
  assert.equal(STEPS.length, 4);
});
