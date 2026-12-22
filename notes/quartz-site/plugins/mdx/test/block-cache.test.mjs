// Checks the block-cache figure against an independent Python replay of the
// same policies (block-cache.gen.py) on the recorded trace and on random
// traces, and against an exhaustive search for the fewest misses.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/block-cache/model.ts");
const r = await load("components/block-cache/render.ts");
const fx = JSON.parse(readFileSync(new URL("./block-cache.fixture.json", import.meta.url)));
const toTrace = (steps) => ({ blocks: 1 + Math.max(...steps.flatMap((s) => s.blocks)), steps });

test("each policy's misses on the recorded trace match the Python replay, step by step", () => {
  for (const [cap, byPolicy] of Object.entries(fx.recorded)) {
    for (const p of m.POLICIES) {
      const run = m.replay(p, r.TRACE, Number(cap));
      assert.equal(run.misses, byPolicy[p][0], `${p} at ${cap} slots`);
      assert.deepEqual(run.stepMisses, byPolicy[p][1], `${p} at ${cap} slots`);
    }
  }
});

test("random traces: policies match the Python replay, and Belady equals the exhaustive optimum", () => {
  for (const c of fx.random) {
    const t = toTrace(c.steps);
    for (const p of m.POLICIES) assert.equal(m.replay(p, t, c.cap).misses, c[p], p);
    assert.equal(m.replay("belady", t, c.cap).misses, c.opt);
  }
});

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("no sequence of the reader's choices beats Belady on the recorded trace", () => {
  for (const cap of [4, 6, 8]) {
    const opt = m.replay("belady", r.TRACE, cap).misses;
    for (let seed = 1; seed <= 200; seed++) {
      const rand = rng(seed);
      let run = m.advance(m.start(cap), r.TRACE);
      while (run.pending) {
        const c = run.pending.candidates;
        run = m.evict(run, r.TRACE, c[Math.floor(rand() * c.length)]);
      }
      assert.ok(run.done);
      assert.ok(run.misses >= opt, `seed ${seed}: ${run.misses} < ${opt}`);
    }
  }
});

test("a block retrieved in the current step is never offered for eviction", () => {
  let run = m.advance(m.start(4), r.TRACE);
  while (run.pending) {
    const need = r.TRACE.steps[run.t].blocks;
    for (const b of run.pending.candidates) assert.ok(!need.includes(b));
    assert.throws(() => m.evict(run, r.TRACE, need.find((b) => run.slots.some((s) => s?.block === b)) ?? -1));
    run = m.evict(run, r.TRACE, m.choose("lru", run, r.TRACE));
  }
});

test("render returns the finished figure at the first decision with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="block-cache">/);
  assert.match(html, /pick a block to evict/);
  const buttons = html.match(/<button[^>]*>/g);
  assert.ok(buttons.length >= 9);
  assert.ok(buttons.every((b) => b.includes("disabled")));
  assert.equal((html.match(/data-block=/g) || []).length, r.FIRST_CAP);
});
