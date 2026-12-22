// Checks the Wide & Deep crosses figure against a NumPy reference
// (wide-crosses.gen.py) that redraws the simulated ratings and retrains the
// three models with its own Adam, plus closed-form and property checks.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/wide-crosses/model.ts");
const r = await load("components/wide-crosses/render.ts");
const fx = JSON.parse(readFileSync(new URL("./wide-crosses.fixture.json", import.meta.url)));
const data = m.simulate();

test("the simulated ratings match the Python draw exactly", () => {
  assert.deepEqual(data.train.n, fx.train_n);
  assert.deepEqual(data.train.k, fx.train_k);
  assert.deepEqual(data.test.n, fx.test_n);
  assert.deepEqual(data.test.k, fx.test_k);
  fx.p_true.forEach((p, c) => assert.ok(Math.abs(m.trueP(c) - p) < 1e-12));
  for (const c of m.UNSEEN_CELLS) assert.equal(data.train.n[c], 0);
});

test("trained models match the NumPy Adam reference", () => {
  for (const [name, f] of Object.entries(fx.fits)) {
    for (const kind of m.KINDS) {
      const res = m.fit(kind, data, f.crosses);
      assert.ok(Math.abs(res.seen - f[kind].seen) < 1e-6, `${name} ${kind} seen ${res.seen} vs ${f[kind].seen}`);
      assert.ok(Math.abs(res.unseen - f[kind].unseen) < 1e-6, `${name} ${kind} unseen`);
      res.prob.forEach((p, c) => assert.ok(Math.abs(p - f[kind].prob[c]) < 1e-6, `${name} ${kind} cell ${c}`));
    }
  }
});

test("wide-only with every seen cross is the saturated model: it predicts each pair's training rate", () => {
  const res = m.fit("wide", data, m.SEEN_CELLS);
  for (const c of m.SEEN_CELLS) {
    const rate = data.train.k[c] / data.train.n[c];
    assert.ok(Math.abs(res.prob[c] - rate) < 0.01, `cell ${c}: ${res.prob[c]} vs ${rate}`);
  }
});

test("a cross on a never-seen pair changes nothing", () => {
  for (const kind of ["wide", "joint"]) {
    const a = m.fit(kind, data, [36]);
    const b = m.fit(kind, data, [36, ...m.UNSEEN_CELLS]);
    assert.deepEqual(a.prob, b.prob);
  }
});

test("a cross moves the wide-only prediction toward its pair's training rate", () => {
  const base = m.fit("wide", data, []);
  for (const [g, h] of m.DELTA) {
    const c = m.cell(g, h);
    const rate = data.train.k[c] / data.train.n[c];
    const withCross = m.fit("wide", data, [c]);
    assert.ok(Math.abs(withCross.prob[c] - rate) < Math.abs(base.prob[c] - rate));
  }
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="wide-crosses">/);
  assert.equal((html.match(/data-cell=/g) || []).length, 64);
  const buttons = html.match(/<button[^>]*>/g);
  assert.equal(buttons.length, 64 + 3 + 2);
  assert.ok(buttons.every((b) => b.includes("disabled")));
  assert.match(html, /never-seen pairs/);
});
