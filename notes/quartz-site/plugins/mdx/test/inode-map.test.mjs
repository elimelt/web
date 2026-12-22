// Checks the inode map model against real file systems. The fixture was made
// by mapping_fixture.py (beside the note) on Linux 6.18 with e2fsprogs 1.47:
//   - sparse files on ext2 images (1 KiB and 4 KiB blocks), where the kernel
//     wrote one block at each test logical block; the script walked the raw
//     inode and indirect blocks in order and recorded the slot taken at each
//     level, and checked the block reached against the kernel's FIEMAP answer;
//   - fully written files on ext2 images, whose pointer-block count comes from
//     st_blocks;
//   - ext4 files with n extents, whose tree shape debugfs reported.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/inode-map/model.ts");
const r = await load("components/inode-map/render.ts");
const fx = JSON.parse(readFileSync(new URL("./inode-map.fixture.json", import.meta.url), "utf8"));

for (const bs of [4096, 1024]) {
  test(`block map paths match a real ext2 image with ${bs}-byte blocks`, () => {
    for (const c of fx[`blockmap_${bs}`]) {
      for (const within of [0, bs - 1]) {
        const p = m.blockPath(c.logical * bs + within, bs);
        assert.equal(p.logical, c.logical);
        assert.equal(p.within, within);
        assert.deepEqual([p.slot, ...p.entries], c.slots, `logical ${c.logical}`);
        // pointer blocks read = blocks in the chain before the data block
        assert.equal(p.level, c.chain.length - 1);
        assert.equal(c.chain.at(-1), c.kernel_physical);
      }
    }
  });

  test(`pointer-block counts match fully written ext2 files, ${bs}-byte blocks`, () => {
    for (const c of fx[`dense_${bs}`]) assert.equal(m.blockMapMetaBlocks(c.blocks, bs), c.pointer_blocks, `${c.blocks} blocks`);
  });
}

test("documented 4 KiB ranges (kernel blockmap.rst)", () => {
  assert.deepEqual(m.levelStarts(4096), [0, 12, 1036, 1049612]);
  // 12 + 1024 + 1024^2 + 1024^3 blocks, so the last is 1,074,791,435. The
  // kernel table prints the triple range's end as 1074791436, one past it.
  assert.equal(m.blockMapCapacity(4096), 1074791436);
  assert.throws(() => m.blockPath(m.blockMapCapacity(4096) * 4096, 4096));
});

test("extent tree shapes match debugfs on a real ext4 image", () => {
  for (const c of fx.extents) {
    const t = m.extentTree(c.extents, 4096);
    assert.equal(t.depth, c.depth, c.file);
    assert.equal(t.blocks, c.tree_blocks, c.file);
    assert.equal(t.leaves, c.leaf_blocks, c.file);
  }
  assert.equal(m.extentsPerBlock(4096), 340);
});

test("block-map pointer blocks equal the distinct pointer blocks on all paths (brute force)", () => {
  // Independent of blockMapMetaBlocks: enumerate every block's path and count
  // distinct (level, prefix) pointer blocks.
  for (const [bs, n] of [[1024, 70000], [4096, 3000]]) {
    const seen = new Set();
    const counts = new Map();
    for (let b = 0; b < n; b++) {
      const p = m.blockPath(b * bs, bs);
      for (let k = 0; k < p.entries.length; k++) seen.add(`${p.slot}:${p.entries.slice(0, k).join(",")}`);
      counts.set(b + 1, seen.size);
    }
    for (const k of [1, 12, 13, 100, 269, 1037, 2061, 3000, 65805, 70000].filter((x) => x <= n))
      assert.equal(m.blockMapMetaBlocks(k, bs), counts.get(k), `${bs}:${k}`);
  }
});

// ---- the layout figure ------------------------------------------------------

/** Reference run splitter, written independently: a run breaks where two neighbours are not adjacent on disk. */
function refRuns(phys) {
  if (!phys.length) return [];
  const runs = [[phys[0]]];
  for (let k = 1; k < phys.length; k++) {
    if (phys[k] === phys[k - 1] + 1) runs.at(-1).push(phys[k]);
    else runs.push([phys[k]]);
  }
  return runs;
}

function randomLayout(rand, n) {
  const on = Array.from({ length: n }, () => rand() < 0.5);
  return on;
}

function mulberry(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("extents from a layout: maximal runs, and both indexes map every logical block to the same disk block", () => {
  const rand = mulberry(7);
  for (let trial = 0; trial < 400; trial++) {
    const on = randomLayout(rand, r.DISK);
    const phys = r.layout(on);
    const ex = m.extentsFrom(phys);
    const ref = refRuns(phys);
    assert.equal(ex.length, ref.length);
    ex.forEach((e, i) => {
      assert.equal(e.len, ref[i].length);
      assert.equal(e.phys, ref[i][0]);
      assert.equal(e.logical, ref.slice(0, i).reduce((s, x) => s + x.length, 0));
    });
    const bm = m.blockMapFrom(phys, 4096);
    phys.forEach((b, k) => {
      assert.equal(m.extentLookup(ex, k), b, `extent lookup of logical ${k}`);
      // the block map, read through the slot and entry blockPath names
      const p = m.blockPath(k * 4096, 4096);
      const viaMap = p.level === 0 ? bm.direct[p.slot] : bm.single[p.entries[0]];
      assert.equal(viaMap, b, `block map lookup of logical ${k}`);
    });
    assert.equal(m.extentLookup(ex, phys.length), null);
    assert.equal(bm.pointerBlocks, phys.length > 12 ? 1 : 0);
  }
});

test("an extent never exceeds 32,768 blocks", () => {
  const phys = Array.from({ length: 70000 }, (_, i) => 5000 + i);
  assert.deepEqual(m.extentsFrom(phys).map((e) => e.len), [32768, 32768, 4464]);
});

test("scaled to 1 GiB: the note's numbers (8 contiguous extents, 257 pointer blocks, 775 extent blocks fully fragmented)", () => {
  assert.equal(m.blockMapMetaBlocks(262144, 4096), 257);
  assert.equal(m.scaledExtents(22, 1, 262144), 8);
  assert.equal(m.extentTree(m.scaledExtents(22, 1, 262144), 4096).blocks, 1);
  assert.equal(m.scaledExtents(24, 24, 262144), 262144);
  assert.equal(m.extentTree(262144, 4096).blocks, 775);
  // the break rate at which extents stop being smaller: about a third of boundaries
  const at = (f) => m.extentTree(m.scaledExtents(1001, 1 + Math.round(f * 1000), 262144), 4096).blocks;
  assert.ok(at(0.3) < 257 && at(0.36) > 257);
});

test("costs: entry bytes are 4 per block and 12 per run", () => {
  const rand = mulberry(11);
  for (let trial = 0; trial < 200; trial++) {
    const on = randomLayout(rand, r.DISK);
    const c = r.costs(on);
    const runs = refRuns(r.layout(on)).length;
    assert.equal(c.bmBytes, 4 * c.blocks);
    assert.equal(c.exBytes, 12 * runs);
    assert.equal(c.exBlocks, runs > 4 ? 1 : 0);
  }
});

test("render: 48 disabled disk blocks, the starting layout and both indexes", () => {
  const html = r.render({});
  assert.equal((html.match(/class="im-blk/g) ?? []).length, r.DISK);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, r.START.length);
  assert.equal((html.match(/<button [^>]*disabled/g) ?? []).length, r.DISK + 1);
  // 22 blocks in 3 runs: 12 direct pointers plus 10 in the indirect block; 3 extents in the inode
  assert.match(html, /22 blocks \(88 KiB\) in 3 runs/);
  assert.match(html, /10 of 1,024 entries used/);
  assert.equal((html.match(/class="im-cell im-ext im-r/g) ?? []).length, 3);
  assert.doesNotMatch(html, /Extent leaf block/);
  assert.doesNotMatch(html, /NaN|undefined/);
  // five runs no longer fit in the inode
  const on = new Array(r.DISK).fill(false);
  for (const i of [0, 2, 4, 6, 8]) on[i] = true;
  assert.match(r.extentsHtml(on), /Extent leaf block/);
  assert.match(r.tableHtml(on), /<td class="im-less">0<\/td>/); // the block map needs no block here
  assert.equal(r.scaleHtml(new Array(r.DISK).fill(false)), "");
});

test("byte formatter", () => {
  assert.equal(m.bytes(49152), "48 KiB");
  assert.equal(m.bytes(0), "0 B");
  assert.equal(m.bytes(2 ** 40 * 4), "4 TiB");
});

test("the note's worked example: byte 5,000,000 is block 1,220, double indirect entries 0 then 184", () => {
  const p = m.blockPath(5_000_000, 4096);
  assert.equal(p.logical, 1220);
  assert.equal(p.within, 2880);
  assert.deepEqual([p.slot, ...p.entries], [13, 0, 184]);
});
