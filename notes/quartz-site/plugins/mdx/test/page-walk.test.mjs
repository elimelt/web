// Checks the page-walk figure's model against an independent Python walker
// (content/systems/operating-systems/memory/paging-experiments/ref_walk.py),
// which rebuilds the same table from the recorded snapshot with its own entry
// encoding and walks 421 addresses, and against facts that follow from the
// x86-64 4-level format and from the snapshot itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/page-walk/model.ts");
const r = await load("components/page-walk/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./page-walk.fixture.json", import.meta.url)));
const tables = m.buildTables();

test("every walk matches the Python reference, entry for entry", () => {
  assert.ok(fixture.cases.length > 300);
  assert.equal(tables.mem.size, fixture.tables);
  for (const c of fixture.cases) {
    const w = m.walk(tables, BigInt(c.va));
    assert.equal(w.outcome, c.outcome, c.va);
    if (c.entries) assert.deepEqual(w.steps.map((s) => m.hex(s.entry)), c.entries, c.va);
    if (c.outcome === "fault") assert.equal(w.faultLevel, c.faultLevel, c.va);
    if (c.outcome === "page") {
      assert.equal(w.pageSize, c.size, c.va);
      assert.equal(m.hex(w.pa), c.pa, c.va);
      assert.equal(w.user, c.user, c.va);
      assert.equal(w.write, c.write, c.va);
      assert.equal(w.exec, c.exec, c.va);
    }
  }
});

test("every recorded page translates to the frame pagemap reported", () => {
  for (const l of m.leaves()) {
    for (let k = 0; k < l.pages; k++) {
      const va = BigInt(l.va) + BigInt(k) * BigInt(l.size);
      const off = BigInt(l.size) - 8n;
      const w = m.walk(tables, va + off);
      assert.equal(w.outcome, "page");
      assert.equal(w.pageSize, l.size);
      const pfn = BigInt(l.pfn) + (l.same ? 0n : BigInt(k) * BigInt(l.size / 4096));
      assert.equal(w.pa, (pfn << 12n) + off);
      // A 4 KiB page takes four reads, a 2 MiB page three and a 1 GiB page two.
      assert.equal(w.steps.length, l.size === 4096 ? 4 : l.size === 2 ** 21 ? 3 : 2);
      // Write permission never exceeds the mapping's, and execute matches it.
      const vma = m.vmaAt(va);
      assert.ok(vma, "leaf inside a mapping");
      if (vma.perms[1] !== "w") assert.equal(w.write, false);
      assert.equal(w.exec, vma.perms[2] === "x");
    }
  }
});

test("the address splits into four 9-bit indices and a 12-bit offset", () => {
  const va = 0x7f3c83428abcn;
  const idx = [4, 3, 2, 1].map((l) => m.indexAt(va, l));
  const rebuilt = idx.reduce((acc, i) => (acc << 9n) | BigInt(i), 0n);
  assert.equal((rebuilt << 12n) | (va & 0xfffn), va);
  assert.deepEqual(idx, [254, 242, 26, 40]);
});

test("canonical form, NULL and an untouched mapping", () => {
  assert.equal(m.isCanonical(0x00007fffffffffffn), true);
  assert.equal(m.isCanonical(0x0000800000000000n), false);
  assert.equal(m.isCanonical(0xffff800000000000n), true);
  assert.equal(m.walk(tables, 0x0000800000001000n).outcome, "gp");
  assert.equal(m.walk(tables, 0xffff888000000000n).outcome, "kernel");
  const nul = m.walk(tables, 0n);
  assert.equal(nul.outcome, "fault");
  assert.equal(nul.faultLevel, 4);
  assert.equal(nul.vma, undefined);
  const un = m.presets().find((p) => p.key === "untouched");
  const w = m.walk(tables, un.va);
  assert.equal(w.outcome, "fault");
  assert.equal(w.vma.name, "anonymous, untouched");
});

test("each preset lands on the kind of page it names", () => {
  const by = Object.fromEntries(m.presets().map((p) => [p.key, m.walk(tables, p.va)]));
  for (const k of ["code", "heap", "stack", "libc", "zero"]) assert.equal(by[k].pageSize, 4096, k);
  assert.equal(by.thp.pageSize, 2 ** 21);
  assert.equal(by.giant.pageSize, 2 ** 30);
  assert.equal(by.code.exec, true);
  assert.equal(by.heap.write, true);
  assert.equal(by.zero.write, false);
  assert.equal(by.zero.vma.perms, "rw-p");
  // Non-leaf entries are the permissive 0x67 Linux uses for user tables.
  for (const s of by.libc.steps.slice(0, 3)) assert.equal(s.entry & 0xfffn, 0x67n);
});

test("parseAddress accepts hex with or without 0x and separators", () => {
  assert.equal(m.parseAddress("0x7f3c_8342_8000"), 0x7f3c83428000n);
  assert.equal(m.parseAddress(" 7F3C83428000 "), 0x7f3c83428000n);
  assert.equal(m.parseAddress("0xg"), null);
  assert.equal(m.parseAddress("0x12345678901234567"), null);
});

test("render: build-time markup is complete and controls start disabled", () => {
  for (const p of m.presets()) {
    const html = r.render({ preset: p.key });
    assert.match(html, /<figure class="pw"/);
    assert.match(html, /name="addr"[^>]*disabled/);
    assert.match(html, /<select name="preset"[^>]*disabled/);
    assert.doesNotMatch(html, /undefined|NaN/);
  }
  const w = m.walk(tables, m.presets().find((p) => p.key === "thp").va);
  assert.equal((r.levels(w, 4).match(/pw-skip/g) || []).length, 1);
  assert.equal((r.bits(w).match(/pw-in-off/g) || []).length, 1);
  assert.equal((r.levels(w, 1).match(/pw-pending/g) || []).length, 3);
});
