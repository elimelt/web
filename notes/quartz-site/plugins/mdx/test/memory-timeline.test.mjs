// Checks the memory timeline figure against the data timeline.py recorded:
// every point the figure draws stacks to the live bytes recorded at that
// event (timeline-raw.json holds every event's exact total), the peak is the
// recorded peak and the one in results.json, and the activations alive at
// the end of the forward pass equal the per-operation formula, written here
// a second time in the figure's model and checked against Python's value.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/training-systems/distributed/memory-of-a-training-step");
const raw = JSON.parse(readFileSync(path.join(dir, "timeline-raw.json"), "utf8"));
const results = JSON.parse(readFileSync(path.join(dir, "results.json"), "utf8"));
const model = await load("components/memory-timeline/model.ts");
const view = await load("components/memory-timeline/render.ts");

const runs = model.SHAPES.flatMap((sh) => model.MODES.map((m) => [sh, m]));

test("every drawn point stacks to the recorded live bytes at that event", () => {
  for (const [sh, m] of runs) {
    const r = model.run(sh, m);
    const rr = raw[`${sh}/${m}`];
    assert.equal(rr.total.length, r.events);
    assert.ok(r.points.length > 100, `${sh}/${m}: ${r.points.length} points`);
    for (const p of r.points) {
      assert.equal(p.total, rr.total[p.event], `${sh}/${m} event ${p.event}`);
      // Seven categories, each rounded to the nearest KiB.
      assert.ok(Math.abs(model.stackBytes(p) - p.total) <= 7 * 512, `${sh}/${m} event ${p.event}: ${model.stackBytes(p)} vs ${p.total}`);
      assert.equal(model.PHASES[rr.phase[p.event]], p.phase);
    }
    // Downsampling keeps the largest event of each bucket, so it cannot miss the envelope by much.
    const step = Math.ceil(r.events / 140);
    for (let i = 0; i < r.events; i++) {
      const near = r.points.filter((p) => Math.abs(p.event - i) <= step);
      assert.ok(near.some((p) => p.total >= rr.total[i]), `${sh}/${m}: event ${i} above its neighbours`);
    }
  }
});

test("the marked peak is the recorded maximum and the one in results.json", () => {
  for (const [sh, m] of runs) {
    const r = model.run(sh, m);
    const rr = raw[`${sh}/${m}`];
    const max = Math.max(...rr.total);
    assert.equal(r.peak, max);
    assert.equal(rr.total[r.peakIndex], max);
    assert.equal(results.timeline[`${sh}/${m}`].peak, max);
    assert.equal(model.pointAt(r, r.peakIndex)?.total, max);
    assert.ok(r.points.every((p) => p.total <= max));
  }
});

test("activations alive at the end of the forward pass equal the per-operation formula", () => {
  for (const [sh, m] of runs) {
    const r = model.run(sh, m);
    const formula = model.analyticActivations(m, r.b, r.s);
    // Stated tolerance: exact, since every saved tensor is accounted for.
    assert.equal(formula, r.actEndForward, `${sh}/${m}`);
    assert.equal(formula, results.timeline[`${sh}/${m}`].act_analytic);
    const ef = model.pointAt(r, r.endForward);
    assert.ok(ef && ef.phase === "forward");
    const act = ef.kib[model.CATS.indexOf("act")] * 1024;
    assert.ok(Math.abs(act - r.actEndForward) <= 512);
  }
  // Checkpointing reduces the retained activations in the order none > selective > full.
  for (const sh of model.SHAPES) {
    const [a, b, c] = model.MODES.map((m) => model.run(sh, m).actEndForward);
    assert.ok(a > b && b > c);
  }
});

test("phases appear in step order and the build renders a finished, disabled figure", () => {
  for (const [sh, m] of runs) {
    const spans = model.phaseSpans(model.run(sh, m)).map((x) => x.phase);
    assert.deepEqual(spans, ["zero_grad", "forward", "backward", "optimizer"]);
    const html = view.render({ shape: sh, mode: m });
    assert.match(html, /<svg[^>]*role="img"/);
    assert.match(html, /peak \d/);
    const controls = html.match(/<(button|input)\b[^>]*>/g);
    assert.ok(controls.length === 6);
    assert.ok(controls.every((c) => / disabled/.test(c)));
    assert.ok(!/NaN|undefined/.test(html));
  }
});
