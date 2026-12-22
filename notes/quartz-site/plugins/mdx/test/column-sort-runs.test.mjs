// Checks the column sort-order figure against an independent reference:
// column-sort-runs.gen.py generates lineitem with join-experiments/tpch_gen.py,
// sorts it with pandas and counts runs, run-length bytes and bitmap bytes for
// eight column orders. The model must give the same numbers. Randomized
// checks compare its counting sort with a comparison sort.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { load } from "./load.mjs";

const m = await load("components/column-sort-runs/model.ts");
const { render } = await load("components/column-sort-runs/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./column-sort-runs.fixture.json", import.meta.url)));
const t = m.generate();

test("generates the same rows as tpch_gen.py", () => {
  assert.equal(t.rows, fixture.rows);
  assert.deepEqual(t.values.l_returnflag, ["A", "N", "R"]);
  assert.deepEqual(t.values.l_linestatus, ["F", "O"]);
  assert.equal(t.values.l_orderkey.length, 15000);
});

for (const c of fixture.cases) {
  test(`matches pandas for order ${c.order.join(", ")}`, () => {
    for (const s of m.analyse(t, c.order)) {
      const want = c.stats[s.column];
      assert.deepEqual({ runs: s.runs, rle: s.rle, bitmap: s.bitmap, raw: s.raw, distinct: s.distinct }, want, s.column);
    }
  });
}

test("counting sort agrees with a comparison sort on random orders", () => {
  let seed = 5;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
  for (let k = 0; k < 4; k++) {
    const order = [...m.COLUMNS].sort(() => rnd() - 0.5).slice(0, 3 + (k % 4));
    const perm = m.sortOrder(t, order);
    const idx = Array.from({ length: t.rows }, (_, i) => i).sort((a, b) => {
      for (const c of order) if (t.codes[c][a] !== t.codes[c][b]) return t.codes[c][a] - t.codes[c][b];
      return a - b;
    });
    assert.deepEqual(Array.from(perm), idx);
  }
});

test("strip bands cover every bucket once", () => {
  const stats = m.analyse(t, m.COLUMNS);
  for (const s of stats) {
    const bands = m.bands(s, t.rows, 200);
    assert.equal(bands[0].y0, 0);
    assert.equal(bands[bands.length - 1].y1, 200);
    for (let i = 1; i < bands.length; i++) assert.equal(bands[i].y0, bands[i - 1].y1);
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="column-sort-runs">/);
  assert.equal((html.match(/name="col"/g) || []).length, 7);
  assert.ok(!/<button(?![^>]*disabled)[^>]*>/.test(html), "every button starts disabled");
  assert.match(html, /60,105 rows/);
});
