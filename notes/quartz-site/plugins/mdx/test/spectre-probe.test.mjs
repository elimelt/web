// Checks the Spectre replay against the recorded leak.c runs: data.ts decodes
// to exactly run 1's probe hits and histograms, and the majority vote matches
// test/spectre-probe.reference.py (a separate Python implementation over the
// same JSON; fixture written by that script) for R in 1, 2, 3, 5, 10, 100.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "spectre-probe.fixture.json"), "utf8"));
const results = path.join(here, "../../../../content/systems/security/speculative-execution-experiments/results");
const raw = (mode) => JSON.parse(readFileSync(path.join(results, `${mode}_run1.json`), "utf8"));
const model = await load("components/spectre-probe/model.ts");
const view = await load("components/spectre-probe/render.ts");

test("data.ts decodes to run 1's recorded probe hits, histograms and threshold", () => {
  for (const mode of model.MODES) {
    const d = raw(mode), r = model.run(mode);
    assert.equal(r.secret, d.secret);
    assert.equal(r.threshold, d.threshold);
    assert.equal(r.hitMedian, d.hit_median);
    assert.equal(r.missMedian, d.miss_median);
    assert.deepEqual(r.hit, d.hit_hist);
    assert.deepEqual(r.miss, d.miss_hist);
    d.bytes.forEach((rounds, k) => {
      const got = model.roundsOf(r, k).map((l) => [...l].sort((a, b) => a - b));
      assert.deepEqual(got, rounds.map((l) => [...l].sort((a, b) => a - b)), `${mode} byte ${k}`);
    });
  }
});

test("each histogram sums to the 20,000 calibration loads and the bins keep every load", () => {
  for (const mode of model.MODES) {
    const r = model.run(mode);
    for (const h of [r.hit, r.miss]) {
      assert.equal(h.length, 400);
      assert.equal(h.reduce((a, b) => a + b, 0), 20000);
      assert.equal(model.bins(h, 10).reduce((a, b) => a + b.count, 0), 20000);
    }
    // the recorded medians fall on the expected side of the threshold
    assert.ok(r.hitMedian <= r.threshold && r.missMedian > r.threshold);
  }
});

test("recovered string matches the Python majority-vote reference", () => {
  for (const mode of model.MODES) {
    const r = model.run(mode);
    for (const [R, want] of Object.entries(fixture[mode].byR)) {
      assert.deepEqual(model.recover(r, Number(R)), want.guesses, `${mode} R=${R}`);
      assert.equal(model.correct(r, Number(R)), want.correct, `${mode} R=${R}`);
    }
    for (const [R, perByte] of Object.entries(fixture[mode].counts)) {
      perByte.forEach((want, k) => {
        const c = model.counts(r, k, Number(R));
        const got = Object.fromEntries(c.flatMap((n, v) => (n ? [[String(v), n]] : [])));
        assert.deepEqual(got, want, `${mode} byte ${k} R=${R}`);
      });
    }
  }
});

test("no fence recovers 40 of 40 bytes at R = 100; LFENCE and masking recover none", () => {
  assert.equal(model.correct(model.run("plain"), 100), 40);
  assert.equal(model.correct(model.run("lfence"), 100), 0);
  assert.equal(model.correct(model.run("mask"), 100), 0);
});

test("vote: highest count wins, lowest value among ties, null when nothing is cached", () => {
  const c = new Array(256).fill(0);
  assert.deepEqual(model.vote(c), { value: null, count: 0, tied: 0 });
  c[200] = 3; c[65] = 3; c[7] = 1;
  assert.deepEqual(model.vote(c), { value: 65, count: 3, tied: 2 });
  c[201] = 4;
  assert.equal(model.vote(c).value, 201);
});

test("every preset renders, with controls disabled and the score from the model", () => {
  for (const mode of model.MODES) {
    for (const R of [1, 3, 10, 100]) {
      for (const byte of [0, 3, 39]) {
        const html = view.render({ mode, rounds: R, byte });
        assert.match(html, /<figure class="spx"/);
        assert.equal((html.match(/data-k="/g) ?? []).length, 80);
        assert.ok(!/<(input|button)\b(?![^>]*\bdisabled\b)[^>]*>/.test(html), "a control is not disabled");
        assert.ok(html.includes(`${model.correct(model.run(mode), R)} of 40 bytes correct`));
        assert.ok(!html.includes("\u2014"));
        assert.equal((html.match(/class="spx-cell/g) ?? []).length, 256);
      }
    }
  }
  // props as strings, and out-of-range values, fall back or clamp
  assert.deepEqual(view.stateFrom({ mode: "lfence", rounds: "7", byte: "12" }), { mode: "lfence", k: 12, R: 7 });
  assert.deepEqual(view.stateFrom({ mode: "nope", rounds: 500, byte: -3 }), { mode: "plain", k: 0, R: 100 });
});
