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
  // Rem sizes from style.scss: a record row and a run heading on desktop and on a phone,
  // and the height of a phone joined-row chip (two 1.1rem lines, padding, 1.5px borders, gap).
  const sizes = [
    { row: 1.75, head: 1.25, out: 1.75 },
    { row: 1.52, head: 1.25, out: 2 * 1.1 + 2 * 0.04 + 3 / 16 + 0.15 },
  ];
  for (const mode of m.MODES) {
    const t = m.trace(mode);
    const res = m.reserve(mode);
    const heads = (runs) => runs.filter((run) => run.length).length;
    for (const { row, head, out } of sizes) {
      const mapH = res.map * row + res.mapHeads * head;
      const redH = res.reduce * row + res.reduceHeads * head;
      for (let i = 0; i < 3; i++) {
        // Step 3 draws one heading per non-empty run plus every record; steps 1-2 only the records.
        assert.ok(t.splits[i].length * row + heads(t.maps[i]) * head <= mapH + 1e-9, `${mode} map ${i}`);
      }
      for (let p = 0; p < 4; p++) {
        // Step 4 draws one heading per map task that sent records; step 6 one chip per joined row.
        assert.ok(t.merged[p].length * row + heads(t.maps.map((runs) => runs[p])) * head <= redH + 1e-9, `${mode} reducer ${p}`);
        assert.ok(t.outputs[p].length * out <= redH, `${mode} reducer ${p} output`);
      }
    }
    assert.match(
      r.render({ mode }),
      new RegExp(`--sj-map-rows:${res.map};--sj-map-heads:${res.mapHeads};--sj-red-rows:${res.reduce};--sj-red-heads:${res.reduceHeads}`),
    );
  }
  assert.deepEqual(m.reserve("tailnum"), { map: 8, mapHeads: 4, reduce: 6, reduceHeads: 3 });
  assert.deepEqual(m.reserve("carrier"), { map: 5, mapHeads: 2, reduce: 11, reduceHeads: 3 });
});

test("short descriptions keep distinct aircraft models and airlines apart", () => {
  const planes = m.trace("tailnum").splits[2];
  assert.deepEqual(
    planes.map((d) => d.short),
    planes.map((d) => d.label.slice(d.label.indexOf(" ") + 1)),
  );
  // Different models stay different once the maker is dropped.
  for (const a of planes) for (const b of planes) if (a.label !== b.label) assert.notEqual(a.short, b.short);
  assert.deepEqual(m.trace("carrier").splits[2].map((d) => d.short), ["American", "JetBlue", "Delta", "ExpressJet", "United"]);
  // A joined row shows what the join added.
  const html = r.reducers(m.trace("tailnum"), 5);
  assert.match(html, /<b>UA1545<\/b> <span class="sj-short">737-824<\/span>/);
});

test("the legend's sample key matches the join key", () => {
  assert.match(r.legend("tailnum"), /<b>N1<\/b> plane row/);
  assert.match(r.legend("carrier"), /<b>UA<\/b> airline row/);
  assert.doesNotMatch(r.legend("carrier"), /N1/);
});
