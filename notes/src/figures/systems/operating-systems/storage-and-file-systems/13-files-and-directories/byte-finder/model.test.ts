import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BLOCK, BLOCKS, EXTENTS, SIZE, chain, extents, parse, pointers } from "./model.ts";

/** ext2's map built the slow way: give out pointer slots in order and write down each address. */
function mapped(): { address: string[]; blocks: number } {
  const address: string[] = [];
  let blocks = 0;
  for (let i = 0; i < 12; i++) address.push(`pointer ${i}`);
  blocks++;
  for (let i = 0; i < 1024; i++) address.push(`single/${i}`);
  blocks++;
  for (let i = 0; i < 1024 && address.length < BLOCKS; i++) {
    blocks++;
    for (let j = 0; j < 1024 && address.length < BLOCKS; j++) address.push(`double/${i}/${j}`);
  }
  return { address, blocks };
}

test("every block of the file has the slot that counting gives", () => {
  const { address, blocks } = mapped();
  for (let b = 0; b < BLOCKS; b += b < 3000 ? 1 : 97) {
    const got = pointers(b).stops.map((s) => s.entry.replace(/^entry | pointer$|,/g, "")).join("/");
    assert.equal(got, address[b], String(b));
  }
  assert.equal(pointers(0).index, blocks);
  assert.equal(blocks, 257);
});

test("byte 5,000,000 is where e2fsprogs put it", () => {
  const seen = readFileSync(new URL("../../../../../../../content/systems/operating-systems/storage-and-file-systems/13-files-and-directories-experiments/check_pointers.txt", import.meta.url), "utf8");
  const used = [...seen.matchAll(/uses entries \[(\d+)\]/g)].map((m) => `entry ${m[1]}`);
  const b = Math.floor(5_000_000 / BLOCK);
  assert.match(seen, new RegExp(`\\(${b}\\):`));
  assert.deepEqual(pointers(b).stops.slice(1).map((s) => s.entry), used);
});

test("extents: one run and every block apart", () => {
  assert.equal(EXTENTS, 340);
  const run = extents(1220, "run");
  assert.deepEqual([run.index, run.stops.map((s) => s.entry)], [1, ["entry 0", "extent for 0 to 32,767"]]);
  assert.deepEqual(extents(BLOCKS - 1, "run").stops.at(-1)!.entry, "extent for 229,376 to 262,143");
  // Pack the scattered file's extents by hand.
  let index = 0;
  let level = BLOCKS;
  while (level > 4) index += level = Math.ceil(level / 340);
  assert.equal(extents(0, "scattered").index, index);
  assert.equal(index, 775);
  for (const b of [0, 339, 340, 1220, 115_600, BLOCKS - 1]) {
    const [root, middle, leaf] = extents(b, "scattered").stops.map((s) => Number(/^entry (\d+)$/.exec(s.entry)?.[1] ?? -1));
    assert.equal((root * 340 + middle) * 340 + (b % 340), b);
    assert.equal(leaf, -1);
  }
});

test("the chain", () => {
  assert.equal(chain(BLOCKS - 1, "run").stops[1].entry, "262,143 links to follow");
  assert.equal(chain(0, "run").stops[1].entry, "no links to follow");
  assert.equal(chain(0, "run").index, 256);
  // Follow a real chain: a file in one run, then one whose every link is in another block of the table.
  for (const [layout, step] of [["run", 1], ["scattered", 1024]] as const)
    for (const b of [0, 1, 2, 1024, 1025, 1220, BLOCKS - 1]) {
      const touched = new Set<number>();
      for (let i = 0; i < b; i++) touched.add(Math.floor((i * step) / 1024));
      assert.equal(chain(b, layout).reads, touched.size, `${layout} ${b}`);
    }
});

test("offsets as typed", () => {
  assert.deepEqual(["5,000,000", "5 000 000", "0", String(SIZE - 1), String(SIZE), "", "-1", "1e3", "x", "9".repeat(400)].map(parse), [5_000_000, 5_000_000, 0, SIZE - 1, null, null, null, null, null, null]);
});
