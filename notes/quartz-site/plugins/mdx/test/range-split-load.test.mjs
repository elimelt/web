// Checks the range sharding figure against counts taken straight from the
// Twitter trace. range_split_data.py (beside the sharding note) compares every
// key with the split keys by bisection and writes the per-range counts for a
// set of split placements to range-split-load.fixture.json; the model gets
// its numbers by adding up precomputed segments, so the two paths share only
// the trace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/range-split-load/model.ts");
const r = await load("components/range-split-load/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./range-split-load.fixture.json", import.meta.url), "utf8"));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomSplits(order, seed) {
  const rand = rng(seed);
  const n = m.orderData(order).segments.length;
  const count = 1 + Math.floor(rand() * (m.MAX_RANGES - 1));
  return m.normalize(order, Array.from({ length: count }, () => 1 + Math.floor(rand() * (n - 1))));
}

test("per-range counts match a direct recomputation from the trace", () => {
  assert.ok(fixture.cases.length >= 16);
  for (const c of fixture.cases) {
    const rs = m.ranges(c.order, c.splits);
    assert.equal(rs.length, c.splits.length + 1);
    assert.deepEqual(rs.map((x) => x.req2), c.req2, `${c.order} ${c.splits} second-half requests`);
    assert.deepEqual(rs.map((x) => x.req1), c.req1, `${c.order} ${c.splits} first-half requests`);
    assert.deepEqual(rs.map((x) => x.keys), c.keys1, `${c.order} ${c.splits} keys`);
    assert.deepEqual(rs.map((x) => x.newKeys), c.newKeys, `${c.order} ${c.splits} new keys`);
  }
});

test("every placement accounts for all requests and keys", () => {
  for (const order of ["trace", "time"]) {
    for (let seed = 1; seed <= 200; seed++) {
      const rs = m.ranges(order, randomSplits(order, seed));
      assert.equal(rs.reduce((a, x) => a + x.req2, 0), m.TOTAL);
      assert.equal(rs.reduce((a, x) => a + x.keys, 0), m.KEYS);
      assert.equal(rs.reduce((a, x) => a + x.newKeys, 0), m.NEW_KEYS);
    }
  }
});

test("no split placement brings the hottest key's range below the key's own share", () => {
  for (const order of ["trace", "time"]) {
    const segs = m.orderData(order).segments;
    const hot = segs.findIndex((s) => s.hot && s.req2 === m.HOTTEST);
    assert.ok(hot >= 0);
    for (let seed = 1; seed <= 500; seed++) {
      const rs = m.ranges(order, randomSplits(order, seed));
      const home = rs.find((x) => x.from <= hot && hot < x.to);
      assert.ok(home.req2 >= m.HOTTEST);
      assert.equal(home.hotReq >= m.HOTTEST, true);
    }
    // Splitting on both sides of it isolates it, and then its range holds exactly its own requests.
    const alone = m.ranges(order, [hot, hot + 1].filter((b) => b > 0 && b < segs.length));
    assert.equal(alone.find((x) => x.from === hot && x.to === hot + 1).req2, m.HOTTEST);
  }
});

test("with timestamp keys every new key lands in the last range", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const rs = m.ranges("time", randomSplits("time", seed));
    const last = rs[rs.length - 1];
    assert.ok(last.tail);
    assert.ok(last.newKeys >= m.orderData("time").tail.newKeys);
    for (const x of rs.slice(0, -1)) assert.equal(x.tail, false);
  }
  // In trace-id order none sort past the end.
  assert.equal(m.orderData("trace").tail.newKeys, 0);
});

test("placement helpers keep splits ordered and in bounds", () => {
  for (const order of ["trace", "time"]) {
    const n = m.orderData(order).segments.length;
    for (let k = m.MIN_RANGES; k <= m.MAX_RANGES; k++) {
      for (const splits of [m.evenByKeys(order, k), m.evenByLoad(order, k)]) {
        assert.equal(splits.length, k - 1);
        splits.forEach((s, i) => {
          assert.ok(s >= 1 && s <= n - 1);
          if (i) assert.ok(s > splits[i - 1]);
        });
      }
    }
    const s = m.evenByKeys(order, 4);
    const moved = m.moveSplit(order, s, 1, 0);
    assert.equal(moved[1], s[0] + 1, "a split stops one segment past its left neighbour");
    const split = m.splitRange(order, s, 0);
    assert.equal(split.length, 4);
  }
  // Load-based splits planned on the first half even out the second half in trace order.
  assert.ok(m.peak(m.ranges("trace", m.evenByLoad("trace", 8))).ratio < m.peak(m.ranges("trace", m.evenByKeys("trace", 8))).ratio);
});

test("render returns the finished figure with its controls disabled", () => {
  for (const order of ["trace", "time"]) {
    const html = r.render({ order });
    assert.match(html, /^<figure class="range-split-load"/);
    assert.equal((html.match(/class="rsl-handle"/g) ?? []).length, 3);
    assert.equal((html.match(/<li class="rsl-range/g) ?? []).length, 4);
    for (const control of html.match(/<(button|input)[^>]*>/g)) assert.match(control, /disabled/, control);
    assert.match(html, /Busiest: range \d, \d\.\d\d times the mean of 4 ranges/);
    assert.match(html, /tabindex="0" role="slider"/);
  }
  assert.match(r.render({ order: "time" }), /61,126 keys created in the second half sort after the last split/);
});
