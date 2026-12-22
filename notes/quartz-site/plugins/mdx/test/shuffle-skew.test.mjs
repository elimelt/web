// Checks the shuffle skew figure's job against the closed form n(n-1)/2, the
// note's three-session example, and a separate Python implementation run on
// the goodbooks-10k window and on random inputs (shuffle-skew.fixture.json).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/shuffle-skew/model.ts");
const r = await load("components/shuffle-skew/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./shuffle-skew.fixture.json", import.meta.url)));

test("a session of n distinct items emits n(n-1)/2 records", () => {
  for (let n = 1; n <= 60; n++) {
    const items = Array.from({ length: n }, (_, i) => `i${i}`);
    assert.equal(m.mapSession(items).length, (n * (n - 1)) / 2);
    assert.equal(new Set(m.mapSession(items)).size, (n * (n - 1)) / 2);
  }
  // duplicates within a line are dropped, as sorted(set(items)) does in the note
  assert.deepEqual(m.parse("A B A, B C\n\n  \nC"), [["A", "B", "C"], ["C"]]);
  // 1,000 items emit 499,500 records, as many as 83,250 four-item sessions
  assert.equal((1000 * 999) / 2, 83250 * 6);
});

test("the note's example: five records reducing to (A,B)=2, (A,C)=1, (B,C)=2", () => {
  for (const R of [1, 2, 3, 8]) for (const combiner of [false, true]) {
    const res = m.run(m.parse(m.EXAMPLE), { cap: 0, combiner, reducers: R });
    assert.equal(res.emitted, 5);
    assert.deepEqual(
      Object.fromEntries(res.top.map((t) => [t.key, t.count])),
      { "A,B": 2, "A,C": 1, "B,C": 2 },
    );
    assert.equal(res.reducers.reduce((a, x) => a + x.records, 0), res.shuffled);
  }
});

test("FNV-1a matches the published test vectors", () => {
  assert.equal(m.fnv1a(""), 0x811c9dc5);
  assert.equal(m.fnv1a("a"), 0xe40c292c);
  assert.equal(m.fnv1a("foobar"), 0xbf9cf968);
});

test("map tasks, reducer loads and hot keys match the Python job", () => {
  const preset = r.PRESETS.goodbooks;
  assert.ok(fixture.cases.length >= 40);
  for (const c of fixture.cases) {
    const text = c.text === "preset" ? preset : c.text;
    const res = m.run(m.parse(text), { cap: c.cap, combiner: c.combiner, reducers: c.R });
    assert.deepEqual(res.maps.map((t) => t.emitted), c.emitted);
    assert.deepEqual(res.reducers.map((x) => x.records), c.loads);
    assert.deepEqual(res.reducers.map((x) => x.keys), c.keys);
    assert.deepEqual(res.reducers.map((x) => x.hottest?.records ?? 0), c.hot);
  }
});

test("the goodbooks window: one session dominates and a cap bounds it", () => {
  const sessions = m.parse(r.PRESETS.goodbooks);
  assert.equal(sessions.length, 400);
  const res = m.run(sessions, { cap: 0, combiner: false, reducers: 8 });
  const big = Math.max(...res.sessions.map((s) => s.records));
  assert.equal(big, (176 * 175) / 2);
  assert.ok(big / res.emitted > 0.6);
  const capped = m.run(sessions, { cap: 20, combiner: false, reducers: 8 });
  assert.ok(Math.max(...capped.sessions.map((s) => s.records)) <= 190);
  // a combiner never increases the shuffle, and the reduced counts do not change
  const comb = m.run(sessions, { cap: 0, combiner: true, reducers: 8 });
  assert.ok(comb.shuffled <= res.shuffled);
  assert.deepEqual(comb.top, res.top);
});

test("render: finished figure with every control disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="shuffle-skew">/);
  for (const control of html.match(/<(button|input|select|textarea)\b[^>]*>/g)) assert.match(control, /disabled/, control);
  assert.equal((html.match(/class="ssk-lane[" ]/g) || []).length, 8);
  assert.match(html, /24,046/);
  assert.match(html, /15,400/);
  assert.doesNotMatch(html, /\bid="/);
  assert.doesNotMatch(html, /—/);
});
