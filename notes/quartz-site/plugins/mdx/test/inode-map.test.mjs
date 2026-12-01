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

test("extents slider spans contiguous to one extent per block", () => {
  const s = 120; // 1 GiB
  assert.equal(r.fileBlocks(s), 262144);
  assert.equal(r.extentsOf(s, 0), 8);
  assert.equal(r.extentsOf(s, 100), 262144);
  // a fully fragmented 1 GiB file needs more extent blocks than block-map blocks
  const t = m.extentTree(262144, 4096);
  assert.equal(m.blockMapMetaBlocks(262144, 4096), 257);
  assert.ok(t.blocks > 257);
});

test("renders both presets and every slider position without throwing", () => {
  for (const preset of ["blockmap", "extents"]) assert.match(r.render({ preset }), /<figure class="im"/);
  for (const bs of [1024, 4096]) for (let v = r.V_MIN; v <= r.maxV(bs); v++) {
    const st = { mode: "blockmap", v, off: r.offsetOf(v), bs, s: 120, frag: 0 };
    r.chainHtml(st); r.pathSummary(st); r.stripSvg(st); r.rangesHtml(st);
  }
  for (let s = r.S_MIN; s <= r.S_MAX; s += 4) for (const frag of [0, 50, 100]) r.compareHtml({ mode: "extents", v: 0, off: 0, bs: 4096, s, frag });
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
  assert.match(r.render({ preset: "blockmap", offset: 5000000 }), /Byte <b>5,000,000<\/b>/);
});
