// The KV-cache attention figure against its NumPy reference
// (content/ml/deep-learning/decoder-only-transformers-experiments/decoder_lab.py
// export): the same int8 weights, the same greedy continuations, attention rows
// and next-character probabilities, and cached decoding equal to a full causal
// forward pass with an explicit mask.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/deep-learning/decoder-only-transformers-experiments/figure");
const ref = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const initial = JSON.parse(readFileSync(path.join(dir, "initial.json"), "utf8"));
const m = await load("components/kv-attention/model.ts");
const v = await load("components/kv-attention/view.ts");
const r = await load("components/kv-attention/render.ts");
const model = m.decode(new Uint8Array(gunzipSync(readFileSync(path.join(dir, "model.bin.gz")))));

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test("the file decodes to the trained model's shape and alphabet", () => {
  assert.deepEqual([model.V, model.d, model.L, model.H, model.T], [65, 64, 2, 4, 64]);
  assert.equal(model.chars.join(""), ref.chars);
  let n = 0;
  for (const a of model.w.values()) n += a.length;
  assert.equal(n, 108352);
  assert.throws(() => m.decode(new Uint8Array(32)));
});

for (const c of ref.checks) {
  test(`“${c.prompt.replace("\n", "\\n")}”: continuation, attention rows and probabilities match NumPy`, () => {
    const { ids, dropped } = m.encode(model, c.prompt);
    assert.deepEqual(dropped, []);
    const run = m.generate(model, ids, ref.gen);
    assert.deepEqual(run.ids, c.ids);
    assert.equal(run.next, c.next);
    for (let l = 0; l < model.L; l++) {
      for (let h = 0; h < model.H; h++) {
        run.rows[l][h].forEach((row, t) => {
          assert.equal(row.length, t + 1);
          row.forEach((w, u) => close(w, c.rows[l][h][t][u], 1e-6, `L${l} H${h} t${t} u${u}`));
          close(row.reduce((s, x) => s + x, 0), 1, 1e-12, "row sum");
        });
      }
    }
    run.top.forEach((top, t) => {
      top.forEach(([id, p], i) => {
        assert.equal(id, c.top[t][i][0], `top ${i} at ${t}`);
        close(p, c.top[t][i][1], 1e-6, `p at ${t}`);
      });
    });
  });

  test(`“${c.prompt.replace("\n", "\\n")}”: cached decoding equals a full causal forward pass`, () => {
    const run = m.generate(model, m.encode(model, c.prompt).ids, ref.gen);
    const full = m.fullForward(model, run.ids);
    for (let l = 0; l < model.L; l++) {
      for (let h = 0; h < model.H; h++) {
        full.maps[l][h].forEach((row, t) => {
          row.forEach((w, u) => (u > t ? assert.equal(w, 0) : close(w, run.rows[l][h][t][u], 1e-12, "map")));
        });
      }
    }
    assert.ok(m.cacheError(model, run.ids) < 1e-12);
  });
}

test("row counts: the cache computes each position once, recomputation P(k + 1) + k(k + 1)/2", () => {
  for (const P of [1, 5, 18]) {
    for (let k = 0; k <= 10; k++) {
      const c = m.rowCounts(P, k);
      assert.equal(c.cached, P + k);
      assert.equal(c.recompute, P * (k + 1) + (k * (k + 1)) / 2);
    }
  }
  assert.equal(m.stepOf(18, 0), 0);
  assert.equal(m.stepOf(18, 17), 0);
  assert.equal(m.stepOf(18, 18), 1);
});

test("the build draws the NumPy run of the default prompt, which the browser reproduces", () => {
  const html = r.render();
  assert.match(html, /<figure class="ka"/);
  assert.match(html, /disabled/);
  const P = initial.prompt.length;
  const cells = (html.match(/class="ka-w"/g) ?? []).length;
  const masked = (html.match(/class="ka-mask"/g) ?? []).length;
  assert.equal(cells, (P * (P + 1)) / 2);
  assert.equal(masked, (P * (P - 1)) / 2);
  const run = m.generate(model, m.encode(model, initial.prompt).ids, initial.gen);
  initial.rows.forEach((row, t) => row.forEach((w, u) => close(w, run.rows[initial.layer][initial.head][t][u], 1e-4, "initial")));
});

test("each step outlines the rows it computes and marks one new key/value row", () => {
  const run = m.generate(model, m.encode(model, initial.prompt).ids, initial.gen);
  for (let k = 0; k <= run.G; k++) {
    const view = { chars: model.chars, ids: run.ids, P: run.P, G: run.G, next: run.next, rows: run.rows[1][3], top: run.top, step: k, layer: 1, head: 3 };
    const svg = v.matrix(view);
    const shown = run.P + k;
    assert.equal((svg.match(/class="ka-new"/g) ?? []).length, k === 0 ? run.P : 1);
    assert.equal((svg.match(/class="ka-old"/g) ?? []).length, k === 0 ? 0 : shown - 1);
    assert.equal((svg.match(/class="ka-row ka-now"/g) ?? []).length, k === 0 ? run.P : 1);
    const text = v.readout(view, v.cacheText(0));
    assert.match(text, k === 0 ? /Prefill/ : new RegExp(`reads ${shown - 1} from the cache`));
  }
});

test("the map keeps one viewBox for every prompt length, so the figure does not change height", () => {
  const boxes = new Set();
  for (const prompt of ["A", "To be", initial.prompt, "abcdefghijklmnopqrst"]) {
    const run = m.generate(model, m.encode(model, prompt).ids, initial.gen);
    for (const k of [0, run.G]) {
      const view = { chars: model.chars, ids: run.ids, P: run.P, G: run.G, next: run.next, rows: run.rows[0][0], top: run.top, step: k, layer: 0, head: 0 };
      boxes.add(v.matrix(view).match(/viewBox="([^"]+)"/)[1]);
    }
  }
  assert.deepEqual([...boxes], [`0 0 ${v.VIEW_W} ${v.VIEW_H}`]);
  assert.equal(v.STEPS, initial.gen);
});

test("the status line stays short: one message, at most about 45 characters", () => {
  assert.equal(v.noteText([], false), "");
  assert.equal(v.noteText(["☃", "9"], true), "Type at least one supported character.");
  assert.equal(v.noteText(["é", "é"], false), "Dropped ‘é’: not in the alphabet.");
  assert.equal(v.noteText(["é", "☃", "4", "é"], false), "Dropped 4 characters not in the alphabet.");
  for (const s of [v.noteText(["é", "☃"], false), v.noteText(Array(20).fill("☃"), true), v.noteText(Array.from("éàüöçñ☃☂☁★☆♠♣♥♦♪♫☺☻✓"), false)]) {
    assert.ok(s.length <= 45, s);
  }
});
