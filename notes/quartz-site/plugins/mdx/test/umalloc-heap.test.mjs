// Checks the umalloc heap figure's port of xv6's malloc against the real
// user/umalloc.c: umalloc-heap.gen.sh compiles it into
// umalloc-heap.harness.c with a stub sbrk and records 300 random malloc/free
// sequences; every returned address and every sbrk call must match. Also
// checks heap invariants (blocks tile the heap; the free list is sorted, has
// no adjacent blocks) and the build-time markup.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/umalloc-heap/model.ts");
const r = await load("components/umalloc-heap/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "umalloc-heap.fixture.json"), "utf8"));

test("fixture exercises growth, failure, splitting and coalescing", () => {
  assert.equal(fixture.length, 300);
  assert.ok(fixture.some((f) => f.sbrk.length >= 3));
  assert.ok(fixture.some((f) => f.results.includes(null)));
  assert.ok(fixture.some((f) => f.sbrk.some((b) => b > 65536)));
});

test("every address and sbrk call matches the real umalloc.c", () => {
  for (const [k, f] of fixture.entries()) {
    const { heap, results } = m.replay(f.ops);
    assert.deepEqual(results, f.results, `sequence ${k}`);
    assert.deepEqual(heap.sbrkCalls, f.sbrk, `sequence ${k}`);
  }
});

test("blocks tile the heap and the free list is sorted with no adjacent blocks", () => {
  for (const f of fixture) {
    const { heap } = m.replay(f.ops);
    let at = 0;
    for (const b of heap.blocks()) {
      assert.equal(b.addr, at);
      at += b.units;
    }
    assert.equal(at * m.UNIT, heap.brk);
    const fl = heap.freeList();
    for (let i = 1; i < fl.length; i++) assert.ok(fl[i - 1][0] + fl[i - 1][1] < fl[i][0]);
  }
});

test("the default state is fragmented: 24000 bytes need sbrk despite enough free bytes", () => {
  const s = r.initialState();
  const free = s.heap.freeList().reduce((a, [, u]) => a + u * m.UNIT, 0);
  assert.ok(free > 24000);
  const before = s.heap.sbrkCalls.length;
  s.heap.malloc(24000);
  assert.equal(s.heap.sbrkCalls.length, before + 1);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render();
  assert.match(html, /^<figure class="umalloc-heap">/);
  const controls = html.match(/<(button|input)\b[^>]*>/g);
  assert.ok(controls.length >= 3);
  for (const c of controls) assert.match(c, /\bdisabled\b/, c);
  assert.match(html, /umh-block/);
});
