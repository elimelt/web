// Checks the shuffle-join stepper against the Python harness beside the note:
// figure-trace.json holds every stage of the same eight-flight join, computed
// by mr.py's HashPartitioner port, sort order and heapq.merge. The full-size
// bars must agree with the records the measured jobs actually shuffled.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/shuffle-join/model.ts");
const r = await load("components/shuffle-join/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.join(here, "../../../../content/systems/databases/derived-data/ch10-batch-processing-experiments");
const ref = JSON.parse(readFileSync(path.join(exp, "figure-trace.json"), "utf8"));
const results = JSON.parse(readFileSync(path.join(exp, "results.json"), "utf8"));

const triple = (rec) => [rec.key, rec.tag, rec.id];

test("Text.hashCode matches the Python port for every key in the sample", () => {
  for (const [key, h] of Object.entries(ref.hash)) assert.equal(m.textHash(key), h, key);
  // Independent spot checks of Java's 31h + b recurrence from h = 1: "UA" = 31(31 + 85) + 65.
  assert.equal(m.textHash("UA"), 31 * (31 + 85) + 65);
  assert.equal(m.textHash(""), 1);
  assert.equal(m.partition("UA", 4), (31 * (31 + 85) + 65) % 4);
});

for (const mode of m.MODES) {
  test(`${mode}: map runs, merges and joined rows match the Python trace`, () => {
    const t = m.trace(mode);
    const want = ref.modes[mode];
    assert.deepEqual(t.maps.map((runs) => runs.map((run) => run.map(triple))), want.maps);
    assert.deepEqual(t.merged.map((run) => run.map(triple)), want.reducers);
    assert.deepEqual(t.outputs.map((o) => o.map((j) => [j.flight.id, j.dim.id])), want.outputs);
  });

  test(`${mode}: every flight with a matching dimension row is joined exactly once`, () => {
    const t = m.trace(mode);
    const dimKeys = new Set(t.splits[2].map((d) => d.key));
    const joined = t.outputs.flat().map((j) => j.flight.id).sort();
    const expected = t.splits[0].concat(t.splits[1]).filter((f) => dimKeys.has(f.key)).map((f) => f.id).sort();
    assert.deepEqual(joined, expected);
    // A key's records all reach one reducer.
    for (const run of t.merged) for (const rec of run) assert.equal(rec.part, t.merged.indexOf(run));
  });

  test(`${mode}: the figure's bars are the records the measured R = 4 jobs shuffled`, () => {
    const runs = results.runs[`join-${mode}-r4`];
    const fig = m.DATA.measured[mode].reducers;
    for (const run of runs) {
      const recs = [...run.reduce].sort((a, b) => a.task - b.task).map((x) => x.records);
      assert.deepEqual(recs, fig.map((x) => x.records));
    }
    for (let p = 0; p < 4; p++) {
      const ms = runs.map((run) => run.reduce.find((x) => x.task === p).dur * 1000).sort((a, b) => a - b);
      assert.ok(Math.abs(ms[(ms.length - 1) / 2] - fig[p].ms) < 0.06, `median of reducer ${p}`);
    }
  });
}

test("carrier loads from the histogram equal the measured carrier job's reducer inputs", () => {
  assert.deepEqual(m.carrierLoads(4), ref.carrier_loads_r4);
  assert.deepEqual(m.carrierLoads(4), m.DATA.measured.carrier.reducers.map((x) => x.records));
  const eight = [...results.runs["join-carrier-r8"][0].reduce].sort((a, b) => a.task - b.task).map((x) => x.records);
  assert.deepEqual(m.carrierLoads(8), eight);
});

test("render: every stage draws three map columns and four reducers, with no undefined or NaN", () => {
  for (const mode of m.MODES) {
    const t = m.trace(mode);
    for (let step = 0; step < m.STEPS; step++) {
      const html = r.maps(t, step) + r.reducers(t, step) + r.explainHtml(t, step) + r.full(mode);
      assert.doesNotMatch(html, /undefined|NaN/);
      assert.equal((r.maps(t, step).match(/class="sj-col"/g) || []).length, 3);
      assert.equal((r.reducers(t, step).match(/sj-col sj-red/g) || []).length, 4);
    }
  }
  const html = r.render({ mode: "carrier" });
  assert.match(html, /data-mode="carrier"/);
  assert.match(html, /disabled/);
  assert.match(r.render({ mode: "bogus" }), /data-mode="tailnum"/);
});

test("the reserved column height covers the tallest column of every stage", () => {
  for (const mode of m.MODES) {
    const t = m.trace(mode);
    let tallestMap = 0;
    let tallestReduce = 0;
    for (let i = 0; i < 3; i++) {
      // Step 2 draws one heading per non-empty run plus every record.
      tallestMap = Math.max(tallestMap, t.splits[i].length + t.maps[i].filter((run) => run.length).length);
    }
    for (let p = 0; p < 4; p++) {
      // Step 3 draws one heading per map task that sent records, the tallest reducer stage.
      tallestReduce = Math.max(tallestReduce, t.merged[p].length + t.maps.filter((runs) => runs[p].length).length);
      assert.ok(t.outputs[p].length <= t.merged[p].length);
    }
    assert.deepEqual(m.reserve(mode), { map: tallestMap, reduce: tallestReduce });
    assert.match(r.render({ mode }), new RegExp(`--sj-map-rows:${tallestMap};--sj-red-rows:${tallestReduce}`));
  }
});
