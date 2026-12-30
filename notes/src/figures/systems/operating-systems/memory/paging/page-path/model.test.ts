import assert from "node:assert/strict";
import { test } from "node:test";
import data from "../../../../../../../content/systems/operating-systems/memory/paging-experiments/tables.json" with { type: "json" };
import { MAPPINGS, TABLES, residentPages } from "../process.ts";
import { MALLOC, groups, hex, nextUsed, parse, randomAddress, walk, withSlot } from "./model.ts";
import { resultHtml, rowsHtml } from "./render.ts";

/** Page number to [frame, writable, executable], by spreading the tree out instead of indexing it. */
function flat(): Map<bigint, [bigint, boolean, boolean]> {
  const out = new Map<bigint, [bigint, boolean, boolean]>();
  for (const t of data.tables) {
    for (const [i, e] of t.entries as [number, string][]) {
      const bits = BigInt(e).toString(2).padStart(64, "0");
      const on = (b: number) => bits[63 - b] === "1";
      if (!on(0) || t.level > 2 || (t.level === 2 && !on(7))) continue;
      const pages = t.level === 2 ? 512 : 1;
      const frame = BigInt(`0b${bits.slice(12, 52)}`) & ~BigInt(pages - 1);
      for (let k = 0; k < pages; k++) out.set((BigInt(t.base) >> 12n) + BigInt(i * pages + k), [frame + BigInt(k), on(1), !on(63)]);
    }
  }
  return out;
}

test("every page in memory is found, at the frame and with the rights of its entry", () => {
  const all = flat();
  assert.equal(all.size, residentPages().length);
  assert.equal(all.size, data.pagemap.agree);
  assert.equal(data.pagemap.differ, 0);
  for (const [page, [frame, write, exec]] of all) {
    const w = walk((page << 12n) + 0x123n);
    assert.equal(w.end, "page");
    assert.equal(w.physical, (frame << 12n) + 0x123n);
    assert.deepEqual([w.write, w.exec], [write, exec]);
    assert.ok(w.mapping, `page ${page} belongs to a mapping`);
  }
});

test("pages that aren't in memory end the walk", () => {
  const all = flat();
  let n = 0;
  for (const m of MAPPINGS) {
    for (let va = m.start; va < m.end; va += 4096n) {
      if (all.has(va >> 12n)) continue;
      n++;
      assert.match(walk(va).end, /^(empty|refused)$/);
    }
  }
  assert.ok(n > 100);
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const depth = [0, 0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) {
    const va = randomAddress(random);
    assert.ok(va < 1n << 47n);
    const w = walk(va);
    assert.equal(w.end, "empty");
    depth[w.steps.length]++;
  }
  // 253 of the 256 top slots a program can use are empty.
  assert.ok(Math.abs(depth[1] / 20000 - 253 / 256) < 0.005, String(depth));
});

test("every table is named by exactly one entry of the level above", () => {
  const seen = new Map<number, number>();
  for (const t of TABLES.values()) if (t.level > 1) for (const e of t.entries.values()) if (e & 1n && !(t.level < 4 && e & 0x80n)) seen.set(Number((e >> 12n) & 0xffffffffffn), t.level);
  assert.equal(seen.size, TABLES.size - 1);
  for (const [frame, level] of seen) assert.equal(TABLES.get(frame)!.level, level - 1);
});

test("the addresses the text uses", () => {
  assert.deepEqual(groups(MALLOC), ["376", "651", "641", "255", "2100"]);
  const w = walk(MALLOC);
  assert.deepEqual([w.end, w.steps.length, w.write, w.exec, w.mapping?.name], ["page", 4, false, true, "libc.so.6"]);
  assert.deepEqual(w.steps.map((s) => s.slot), [254, 425, 417, 173]);
  assert.equal(walk(0n).end, "empty");
  assert.equal(walk(0n).steps.length, 1);
  assert.equal(walk(0x800000000000n).end, "malformed");
  assert.equal(walk(0xffffffff81000000n).end, "kernel");
});

test("typed addresses", () => {
  assert.equal(parse("0x7f6a742ad440"), MALLOC);
  assert.equal(parse(" 376 651 641 255 2100 "), MALLOC);
  assert.equal(parse("0o3766516412552100"), MALLOC);
  assert.equal(parse("3766516412552100"), MALLOC);
  assert.equal(parse("7f6a`742ad440"), MALLOC);
  assert.equal(parse("10"), 16n);
  for (const bad of ["", "hello", `0x1${"0".repeat(16)}`, "9".repeat(5000), "0x", "-1"]) assert.equal(typeof parse(bad), "string", bad.slice(0, 20));
  assert.equal(hex(0n), "0x0");
});

test("moving along a table", () => {
  assert.equal(withSlot(MALLOC, 1, 174), MALLOC + 4096n);
  assert.equal(withSlot(MALLOC, 0, 0), MALLOC - 0x440n);
  assert.equal(withSlot(0n, 4, 511), 0xffffff8000000000n);
  assert.equal(withSlot(0xffffff8000001234n, 4, 254), (254n << 39n) + 0x1234n);
  assert.equal(walk(withSlot(MALLOC, 4, 300)).end, "kernel");
  assert.equal(nextUsed([1, 5, 9], 5, 1), 9);
  assert.equal(nextUsed([1, 5, 9], 5, -1), 1);
  assert.equal(nextUsed([1, 5, 9], 9, 1), 9);
});

test("what the figure says matches the mapping, not only the entry", () => {
  const says = (va: bigint) => resultHtml(walk(va));
  assert.match(says(0x7f6a74500000n), /first write would fault/);
  assert.match(says(MALLOC), /read it and run it/);
  assert.match(says(0x7fff48e40a10n), /read and write it/);
  assert.match(says(0x7f6a7453b000n), /may have left this one empty/);
  assert.match(says(0x7f6a74510000n), /fill in the missing entries/);
  assert.match(says(0x7f6a74534000n), /is 0\. This is a page whose permissions were all taken away/);
  assert.doesNotMatch(rowsHtml(walk(0xffffffff81000000n), false), /no table to read/);
});
