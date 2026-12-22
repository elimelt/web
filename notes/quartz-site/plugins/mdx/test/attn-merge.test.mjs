// Checks the online-softmax figure against independent references: the
// float64 outputs measure.py computed from the same recorded rows, a direct
// softmax, and randomized property checks on the merge.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const model = await load("components/attn-merge/model.ts");
const comp = await load("components/attn-merge/component.ts");
const data = JSON.parse(readFileSync(new URL("../../../../content/ml/serving-systems/attention-kernels/figure.json", import.meta.url)));
const rows = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, model.decodeRow(v)]));

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function randomRow(r, keys, dh, spread) {
  const logits = Array.from({ length: keys }, () => (r() - 0.5) * spread);
  const v = Float64Array.from({ length: keys * dh }, () => r() * 2 - 1);
  const row = { layer: 0, head: 0, keys, dh, logits, v, ref: [] };
  row.ref = model.exact(row);
  return row;
}

test("half-precision decoding", () => {
  assert.equal(model.f16(0x3c00), 1);
  assert.equal(model.f16(0xc000), -2);
  assert.equal(model.f16(0x7bff), 65504);
  assert.equal(model.f16(0x0001), 2 ** -24);
  assert.equal(model.f16(0x7c00), Infinity);
});

test("the recorded rows reproduce measure.py's float64 outputs", () => {
  for (const [k, row] of Object.entries(rows)) {
    assert.equal(row.v.length, row.keys * row.dh);
    assert.ok(model.relErr(model.exact(row), row.ref) < 1e-12, k);
  }
});

test("streaming gives exact attention at every block, with and without FA-4's threshold", () => {
  for (const row of Object.values(rows)) {
    for (const block of [16, 32, 64]) {
      for (const tau of [null, model.TAU]) {
        const steps = model.stream(row, block, tau);
        assert.equal(steps.length, Math.ceil(row.keys / block));
        for (const s of steps) assert.ok(s.err < 1e-12, `block ${block} tau ${tau} step ${s.block}: ${s.err}`);
        assert.ok(model.relErr(steps.at(-1).out, row.ref) < 1e-12);
      }
    }
  }
});

test("rescale counts match measure.py for 32-key blocks", () => {
  for (const [k, d] of Object.entries(data)) {
    assert.equal(model.rescaleCounts(rows[k], 32, model.TAU).rises, d.rises32, k);
  }
});

test("with the threshold, no weight exceeds e^tau and m lags the true max by at most tau", () => {
  const r = rng(7);
  for (let t = 0; t < 40; t++) {
    const row = randomRow(r, 1 + Math.floor(r() * 300), 8, 40);
    for (const s of model.stream(row, 16, model.TAU)) {
      assert.ok(s.trueMax - s.m <= model.TAU + 1e-12);
      assert.ok(s.m <= s.trueMax);
      assert.ok(Math.exp(s.blockMax - s.m) <= 256 * (1 + 1e-12));
    }
  }
});

test("split-KV with any number of chunks merges to exact attention", () => {
  for (const row of Object.values(rows)) {
    for (const S of [1, 2, 3, 4, 8, 16, 256]) {
      const sp = model.splitKV(row, S);
      assert.ok(sp.err < 1e-12, `S=${S}: ${sp.err}`);
      assert.ok(Math.abs(sp.share.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    }
  }
});

test("the merge is associative and commutative", () => {
  const r = rng(11);
  for (let t = 0; t < 50; t++) {
    const row = randomRow(r, 60, 6, 60);
    const cut = [0, 7, 30, 44, 60];
    const [a, b, c, d] = cut.slice(0, -1).map((lo, i) => model.chunkState(row, lo, cut[i + 1], 8));
    const orders = [
      model.merge2(model.merge2(model.merge2(a, b), c), d),
      model.merge2(a, model.merge2(b, model.merge2(c, d))),
      model.merge2(model.merge2(d, b), model.merge2(c, a)),
    ];
    for (const s of orders) {
      assert.ok(model.relErr(model.normalize(s), row.ref) < 1e-12);
      assert.ok(Math.abs(model.lse(s) - model.lse(orders[0])) < 1e-12);
    }
  }
});

test("large logits do not overflow", () => {
  const row = randomRow(rng(3), 200, 4, 4000);
  assert.ok(model.stream(row, 32, null).at(-1).err < 1e-12);
  assert.ok(model.splitKV(row, 8).err < 1e-12);
});

test("render draws each preset with its controls disabled", () => {
  for (const preset of ["stream", "fa4", "split"]) {
    const html = comp.render({ preset, row: "typical", step: 2 });
    assert.match(html, /<figure class="am"/);
    assert.match(html, /disabled/);
    assert.match(html, new RegExp(`data-mode="${preset}"`));
  }
  assert.match(comp.render({ preset: "fa4" }), /true running max/);
});
