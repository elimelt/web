import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEPTH, MOST, QUARTERS, fit, occupancy } from "./model.ts";
import { slabs } from "./render.ts";

const csv = readFileSync(new URL("../../../../../content/hardware/gpu-architecture-rtl/occupancy/occupancy_h100_reference.csv", import.meta.url), "utf8");

test("NVIDIA's calculator agrees on all 6,188 launches E recorded", () => {
  const rows = csv.trim().split("\n").slice(1).map((l) => l.split(",").map(Number));
  assert.equal(rows.length, 6188);
  for (const [threads, regs, smem, blocks, warps, bySlots, byRegs, byShared] of rows) {
    const o = occupancy({ threads, regs, smemKB: smem / 1024 });
    assert.deepEqual([o.blocks, o.warps, o.bySlots, o.byRegs, o.byShared], [blocks, warps, bySlots, byRegs, byShared], `${threads} ${regs} ${smem}`);
  }
});

// The recorded launches hold no register count that tells rounding to 8 from none,
// so the steps between multiples of 8 are the rule's own, worked out by hand here.
test("the steps the page names", () => {
  assert.deepEqual([32, 33, 40, 41, 48, 64, 128, 255].map((r) => fit(r).warps), [64, 48, 48, 40, 40, 32, 16, 8]);
});

test("what is drawn fits, and is what is counted", () => {
  for (let r = 1; r <= MOST; r++) {
    const s = slabs(r);
    assert.equal(s.count * QUARTERS, fit(r).warps);
    assert.ok(s.count * s.given <= DEPTH && s.given - r < 8 && s.given >= r);
    // One more would not fit, or has no slot.
    assert.ok((s.count + 1) * s.given > DEPTH || s.count === 16);
  }
});

test("shared memory: two blocks of 100 KB, whatever the registers", () => {
  assert.equal(occupancy({ threads: 128, regs: 16, smemKB: 100 }).warps, 8);
  assert.equal(occupancy({ threads: 256, regs: 32, smemKB: 100 }).warps, 16);
});
