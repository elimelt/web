import assert from "node:assert/strict";
import { test } from "node:test";
import { PAGE, press, SLOTS, slotFor, store, taken, unpress } from "./model.ts";
import { bytes, KINDS, pageHtml, pageOf, TEXT } from "./render.ts";

// What /dev/zram0 with lz4 held for each of these pages on Linux 7.4 (swap-experiments/zsizes.c).
const KERNEL: Record<string, number> = { python: 955, javascript: 1216, database: 1633, compiler: 1118, source: 2222, numbers: 4096, zipped: 4096 };

test("the pages shown take what they took in the kernel", () => {
  for (const [kind, size] of Object.entries(KERNEL)) {
    const packed = press(bytes(kind)).size;
    assert.equal(taken(packed) === PAGE ? PAGE : packed, size, kind);
  }
});

test("the pieces put the page together again, whatever is in it", () => {
  let seed = 1;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const pages = KINDS.slice(0, 7).map(([k]) => bytes(k));
  for (let i = 0; i < 300; i++) {
    const page = new Uint8Array(PAGE);
    const letters = 1 + rnd(40);
    for (let at = 0; at < PAGE; at++) page[at] = at > 64 && rnd(4) ? page[at - 1 - (i % 60)] : rnd(letters);
    pages.push(page);
  }
  for (const page of pages) {
    const { pieces, size } = press(page);
    assert.deepEqual(unpress(page, pieces), page);
    assert.equal(pieces.reduce((sum, p) => sum + p.length, 0), PAGE);
    assert.ok(size >= pieces.reduce((sum, p) => sum + (p.from === undefined ? p.length : 3), 0) - 3);
  }
});

test("slots: nothing between 3,632 bytes and a page", () => {
  assert.deepEqual(SLOTS.slice(0, 2), [{ size: 4096, pages: 1, slots: 1 }, { size: 3632, pages: 8, slots: 9 }]);
  assert.equal(slotFor(3624).size, 3632);
  assert.equal(taken(3625), PAGE);
  for (let size = 1; size <= PAGE; size++) assert.ok(taken(size) >= size && taken(size) <= PAGE);
});

test("a page of one word is not stored, and any text can be shown", () => {
  assert.equal(store(new Uint8Array(PAGE)), null);
  assert.equal(store(new Uint8Array(PAGE).fill(97)), null);
  for (const text of ["", "a", TEXT, "é<&>".repeat(3000)]) {
    const page = pageOf(text);
    assert.equal(page.length, PAGE);
    assert.ok(!pageHtml(page, store(page)).includes("<&"));
  }
});

test("base64 of the source text", () => {
  const b64 = btoa(String.fromCharCode(...bytes("source").subarray(0, 3072)));
  assert.equal(b64.length, PAGE);
  assert.ok(press(pageOf(b64)).size > press(bytes("source")).size);
});
