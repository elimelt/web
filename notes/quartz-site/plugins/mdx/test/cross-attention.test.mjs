// The cross-attention figure against its NumPy reference
// (content/ml/deep-learning/encoder-decoder-transformers-experiments/xattn_lab.py
// export, which decodes with its own incremental NumPy implementation): the
// same int8 weights give the same greedy outputs, top-3 probabilities and
// self- and cross-attention rows; step-by-step decoding equals the
// teacher-forced pass with an explicit causal mask; and the build-time markup
// keeps one size for every source.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/deep-learning/encoder-decoder-transformers-experiments/figure");
const ref = JSON.parse(gunzipSync(readFileSync(path.join(dir, "figure-check.json.gz"))).toString("utf8"));
const initial = JSON.parse(readFileSync(path.join(dir, "initial.json"), "utf8"));
const m = await load("components/cross-attention/model.ts");
const v = await load("components/cross-attention/view.ts");
const r = await load("components/cross-attention/render.ts");
const model = m.decode(new Uint8Array(gunzipSync(readFileSync(path.join(dir, "model.bin.gz")))));

const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} vs ${b}`);

test("the file decodes to the trained model's shape and vocabulary", () => {
  assert.deepEqual([model.d, model.H, model.enc, model.dec, model.maxSrc], [initial.d, initial.heads, 2, initial.dec, v.MAX_SRC]);
  assert.deepEqual(model.chars.slice(3), ref.vocab.slice(3));
  let n = 0;
  for (const a of model.w.values()) n += a.length;
  assert.equal(n, initial.params);
  assert.throws(() => m.decode(new Uint8Array(40)));
});

test("sinusoidal positions match the closed form", () => {
  for (const pos of [0, 1, 7, 39]) {
    const pe = m.position(pos, model.d);
    for (let i = 0; i < model.d; i += 2) {
      close(pe[i], Math.sin(pos / 10000 ** (i / model.d)), 1e-15, `sin ${pos} ${i}`);
      close(pe[i + 1], Math.cos(pos / 10000 ** (i / model.d)), 1e-15, `cos ${pos} ${i}`);
    }
  }
});

for (const c of ref.checks) {
  test(`“${c.text}”: output, probabilities and attention rows match NumPy`, () => {
    const { ids, dropped } = m.encode(model, c.text);
    assert.deepEqual(dropped, []);
    assert.deepEqual(ids, c.ids);
    const run = m.generate(model, ids);
    assert.deepEqual(run.out, c.out);
    run.top.forEach((top, t) =>
      top.forEach(([id, p], i) => {
        assert.equal(id, c.top[t][i][0], `top ${i} at step ${t}`);
        close(p, c.top[t][i][1], 1e-6, `p at step ${t}`);
      }),
    );
    for (let l = 0; l < model.dec; l++) {
      for (let h = 0; h < model.H; h++) {
        run.self[l][h].forEach((row, t) => {
          assert.equal(row.length, t + 1);
          row.forEach((w, u) => close(w, c.self[l][h][t][u], 1e-6, `self L${l} H${h} t${t} u${u}`));
        });
        run.cross[l][h].forEach((row, t) => {
          assert.equal(row.length, ids.length);
          row.forEach((w, u) => close(w, c.cross[l][h][t][u], 1e-6, `cross L${l} H${h} t${t} u${u}`));
          close(row.reduce((s, x) => s + x, 0), 1, 1e-12, "row sum");
        });
      }
    }
  });

  test(`“${c.text}”: step-by-step decoding equals the teacher-forced pass`, () => {
    const run = m.generate(model, m.encode(model, c.text).ids);
    const full = m.teacherForced(model, run.src, run.out.slice(0, -1));
    for (let l = 0; l < model.dec; l++) {
      for (let h = 0; h < model.H; h++) {
        // The full pass's masked entries are exactly zero.
        full.self[l][h].forEach((row, t) => row.forEach((w, u) => u > t && assert.equal(w, 0)));
      }
    }
    assert.ok(m.agreement(model, run) < 1e-12);
  });
}

test("the build-time figure is the reference run, and characters outside the vocabulary are dropped", () => {
  const html = r.render();
  assert.ok(html.includes(`value="${initial.prompt}"`));
  assert.ok(html.includes(v.outputText({ chars: initial.vocab, out: initial.out })));
  assert.equal((html.match(/<svg /g) ?? []).length, 2);
  const { ids, dropped } = m.encode(model, "8 Dec 2026 ☃");
  assert.deepEqual(dropped, ["☃"]);
  assert.equal(ids.length, 11);
  assert.equal(m.encode(model, "x".repeat(60)).ids.length, v.MAX_SRC);
});

test("both panels keep their viewBox for every source length and step", () => {
  const box = (html) => [...html.matchAll(/viewBox="([^"]+)"/g)].map((x) => x[1]);
  const want = null;
  let seen = want;
  for (const text of ["1 Mai 2000", "Tuesday, December 8, 2026", "quarta-feira, 30 de setembro de 2026"]) {
    const run = m.generate(model, m.encode(model, text).ids);
    for (let k = 0; k <= run.out.length; k++) {
      const view = { chars: model.chars, src: run.src, out: run.out, top: run.top, self: run.self[1][0], cross: run.cross[1][0], step: k, layer: 1, head: 0 };
      const b = [...box(v.crossMatrix(view)), ...box(v.selfMatrix(view))].join("|");
      seen ??= b;
      assert.equal(b, seen);
    }
  }
});

test("labels: step names, plural rows and the readout's numbers", () => {
  assert.equal(v.stepLabel(0), "encode");
  assert.equal(v.stepLabel(3), "decode 3");
  const run = m.generate(model, m.encode(model, "8 Dec 2026").ids);
  const view = { chars: model.chars, src: run.src, out: run.out, top: run.top, self: run.self[0][0], cross: run.cross[0][0], step: 2, layer: 0, head: 0 };
  const text = v.readout(view, v.checkText(0));
  assert.match(text, /<strong>10<\/strong> for cross-attention, computed once/);
  assert.match(text, /<strong>2<\/strong> for self-attention, one per step/);
  assert.match(text, /; runner-up ‘/);
  const label = (step) => /aria-label="([^"]*)"/.exec(v.selfMatrix({ ...view, step }))[1];
  assert.match(label(0), /no decoder input exists before the first decoding step\.$/);
  assert.match(label(1), /over 1 decoder input;/);
  assert.match(label(2), /over 2 decoder inputs;/);
  assert.equal(v.noteText([], true, 0, true), "Type at least one supported character.");
  assert.equal(v.noteText([], false, 11, false), "No end token after 11 steps.");
});
