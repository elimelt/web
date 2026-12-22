// Checks the padding-packing figure against packing_reference.py (exact
// content counts, numpy.interp of the measured costs, and a brute-force
// search over every partition into equal batches).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/pad-packing/model.ts");
const r = await load("components/pad-packing/render.ts");
const fx = JSON.parse(readFileSync(new URL("./pad-packing.fixture.json", import.meta.url)));
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);

test("single-sequence encoder time matches numpy.interp of the measured medians", () => {
  for (const { T, ms } of fx.single) close(m.encoderMs(T), ms, `T=${T}`);
});

test("kept lengths, batch times and batch padding match the Python reference", () => {
  for (const c of fx.cases) {
    assert.deepEqual(c.durations.map(m.keptTokens), c.kept);
    close(m.packingMs(c.durations, c.packing), c.packing_ms, "ms");
    assert.equal(m.packingPadding(c.durations, c.packing), c.packing_padding);
  }
});

test("sorting by kept length and chunking is optimal in time and padding (brute force)", () => {
  for (const c of fx.cases) {
    const p = m.sortedPacking(c.durations, c.size);
    close(m.packingMs(c.durations, p), c.best_ms, "sorted time vs brute-force minimum");
    assert.equal(m.packingPadding(c.durations, p), c.best_padding);
  }
});

test("no packing beats one sequence per clip at its own kept length, and none is slower than unpruned windows", () => {
  for (const c of fx.cases) {
    const ideal = c.durations.reduce((a, d) => a + m.encoderMs(m.keptTokens(d)), 0);
    assert.ok(c.best_ms >= ideal - 1e-9);
    assert.ok(c.packing_ms <= m.unprunedMs(c.durations) + 1e-9);
  }
});

test("the opening queue has one long clip that sets its batch's length", () => {
  const s = r.initialState();
  assert.equal(s.durations.length, m.CLIPS);
  const long = s.durations.findIndex((d) => m.keptTokens(d) === m.N_CTX);
  assert.ok(long >= 0);
  const b = s.batches.find((x) => x.includes(long));
  assert.equal(m.batchCost(b.map((i) => s.durations[i])).length, m.N_CTX);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="pad-packing">/);
  assert.equal((html.match(/data-clip=/g) || []).length, 12);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 15);
  assert.ok(buttons.every((b) => b.includes("disabled")));
  assert.match(html, /Unpruned windows/);
});
