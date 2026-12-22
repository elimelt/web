// Checks the heap fragmentation model against allocator.py, an independent
// Python allocator beside the garbage collection note, on the 250 random
// heaps in fixtures.json; checks properties (free words conserved by every
// operation, compaction satisfies any request no larger than the free space,
// first fit fails only when no hole is large enough); and checks that
// render() is the finished figure with its controls disabled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/heap-fragmentation/model.ts");
const r = await load("components/heap-fragmentation/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixtures = JSON.parse(
  readFileSync(path.join(here, "../../../../content/software/java/garbage-collection-heap-fragmentation/fixtures.json"), "utf8"),
);
const toObjs = (f) => f.objs.map(([start, size, live], i) => ({ id: `o${i}`, start, size, live: !!live }));

test("the fixtures include requests that first fit fails but compaction serves", () => {
  assert.equal(fixtures.length, 250);
  assert.ok(fixtures.filter((f) => f.firstFit === null && f.bumpFits).length > 30);
  assert.ok(fixtures.filter((f) => f.firstFit !== null).length > 30);
});

test("holes, first fit, compaction and copying match allocator.py", () => {
  for (const f of fixtures) {
    const objs = toObjs(f);
    assert.deepEqual(m.holes(objs).map((h) => [h.start, h.size]), f.holes);
    assert.equal(m.firstFit(objs, f.request), f.firstFit);
    const c = m.compact(objs);
    const starts = new Map(c.objs.map((o) => [o.id, o.start]));
    assert.deepEqual(objs.map((o) => (o.live ? starts.get(o.id) : null)), f.compactStarts);
    assert.equal(c.words, f.compactMoved);
    assert.equal(c.top, f.top);
    const cp = m.copy(objs);
    assert.equal(cp.words, f.copied);
    assert.equal(m.bumpFits(cp.top, f.request), f.bumpFits);
  }
});

function randomHeap(rnd) {
  const objs = [];
  let at = 0;
  while (at < m.HEAP) {
    const size = Math.min(1 + Math.floor(rnd() * 6), m.HEAP - at);
    objs.push({ id: `x${objs.length}`, start: at, size, live: rnd() < 0.6 });
    at += size;
  }
  return objs;
}

test("properties: free words conserved, compaction serves any request that fits in the free total", () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 0; k < 400; k++) {
    let objs = randomHeap(rnd);
    const free = m.freeWords(objs);
    assert.equal(m.holes(objs).reduce((s, h) => s + h.size, 0), free, "holes sum to the free words");
    const c = m.compact(objs);
    assert.equal(m.HEAP - c.top, free, "compaction conserves free words");
    assert.equal(m.holes(c.objs).length, free ? 1 : 0, "one hole after compaction");
    for (let n = 1; n <= m.HEAP; n++) {
      assert.equal(m.bumpFits(c.top, n), n <= free, "compaction serves n iff n <= free");
      const at = m.firstFit(objs, n);
      const largest = Math.max(0, ...m.holes(objs).map((h) => h.size));
      assert.equal(at !== null, n <= largest, "first fit fails only when no hole is large enough");
    }
    assert.ok(c.words <= m.copy(objs).words, "sliding moves no more than copying");
    // A run of allocations and frees keeps objects disjoint and inside the heap.
    for (let step = 0; step < 10; step++) {
      const n = 1 + Math.floor(rnd() * 6);
      const at = m.firstFit(objs, n);
      if (at !== null) {
        const before = m.freeWords(objs);
        objs = m.place(objs, at, n, m.nextId(objs));
        assert.equal(m.freeWords(objs), before - n);
      }
      const live = objs.filter((o) => o.live);
      if (live.length && rnd() < 0.5) objs = m.toggle(objs, live[Math.floor(rnd() * live.length)].id);
      const used = new Array(m.HEAP).fill(0);
      for (const o of objs) if (o.live) for (let w = o.start; w < o.start + o.size; w++) used[w]++;
      assert.ok(used.every((u) => u <= 1), "live objects never overlap");
    }
  }
});

test("the starting heap has 14 free words, a largest hole of 4, and a 6-word request that first fit fails", () => {
  const objs = m.startHeap();
  assert.equal(objs.reduce((s, o) => s + o.size, 0), m.HEAP);
  assert.equal(m.freeWords(objs), 14);
  assert.equal(Math.max(...m.holes(objs).map((h) => h.size)), 4);
  assert.equal(m.firstFit(objs, m.START_REQUEST), null);
  assert.equal(m.compact(objs).words, 30);
});

test("render is the finished figure with every control disabled", () => {
  const html = r.render();
  assert.match(html, /<figure class="heap-fragmentation">/);
  assert.match(html, /First fit fails: 14 words are free, but the largest hole has 4/);
  assert.match(html, /Moves 30 words/);
  assert.ok(!/<(button|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.equal((html.match(/tabindex="0"/g) || []).length, 16);
});
