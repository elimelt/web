// The word embedding explorer against an independent NumPy computation on the
// same quantized vectors
// (content/ml/nlp/word-embeddings-experiments/export_figure.py): nearest
// neighbours, 3CosAdd analogies with and without the query words excluded,
// and accuracy over every stored analogy question.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { load } from "./load.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, "../../../../content/ml/nlp/word-embeddings-experiments/figure");
const ref = JSON.parse(readFileSync(path.join(dir, "figure-check.json"), "utf8"));
const initial = JSON.parse(readFileSync(path.join(dir, "initial.json"), "utf8"));
const m = await load("components/embedding-explorer/model.ts");
const r = await load("components/embedding-explorer/render.ts");
const e = m.decode(new Uint8Array(gunzipSync(readFileSync(path.join(dir, "vectors.bin.gz")))));

const TOL = 1e-9;

// Same scores within TOL, and the same words except where two scores tie within TOL.
function sameRanking(got, idx, cos, what) {
  assert.equal(got.length, idx.length, `${what}: length`);
  got.forEach((s, i) => {
    assert.ok(Math.abs(s.cos - cos[i]) < TOL, `${what}: score ${i} ${s.cos} vs ${cos[i]}`);
    if (s.idx !== idx[i]) {
      const j = idx.indexOf(s.idx);
      assert.ok(j >= 0 && Math.abs(cos[j] - cos[i]) < TOL, `${what}: word ${i} ${e.words[s.idx]} vs ${e.words[idx[i]]}`);
    }
  });
}

test("the file decodes to unit vectors, words and questions", () => {
  assert.equal(e.n, ref.n);
  assert.equal(e.d, ref.d);
  assert.equal(e.words.length, e.n);
  assert.equal(new Set(e.words).size, e.n);
  assert.deepEqual(e.sections, ref.sections);
  for (let i = 0; i < e.n; i++) {
    let ss = 0;
    for (let j = 0; j < e.d; j++) ss += e.vectors[i * e.d + j] ** 2;
    assert.ok(Math.abs(ss - 1) < 1e-12, `row ${i}`);
  }
  assert.equal(e.section.length, ref.accuracy.excl.total);
  for (const x of e.questions) assert.ok(x < e.n);
  assert.throws(() => m.decode(new Uint8Array(24)));
});

test(`${ref.neighbours.length} words have the reference's 10 nearest neighbours`, () => {
  for (const c of ref.neighbours) {
    const i = m.lookupWord(e, c.word);
    sameRanking(m.neighbours(e, i, 10), c.idx, c.cos, c.word);
  }
});

test(`${ref.analogies.length} analogies match the reference with and without exclusion`, () => {
  for (const c of ref.analogies) {
    const [a, b, d] = c.q.map((w) => m.lookupWord(e, w));
    sameRanking(m.analogy(e, a, b, d, 5, true).top, c.excl.idx, c.excl.cos, `${c.q} excl`);
    sameRanking(m.analogy(e, a, b, d, 5, false).top, c.incl.idx, c.incl.cos, `${c.q} incl`);
    for (const s of m.analogy(e, a, b, d, 5, true).top) assert.ok(![a, b, d].includes(s.idx));
  }
});

test("accuracy over every stored question matches the reference", () => {
  for (const [mode, exclude] of [["excl", true], ["incl", false]]) {
    const got = m.accuracy(e, exclude);
    const want = ref.accuracy[mode];
    assert.equal(got.correct, want.correct, mode);
    assert.equal(got.total, want.total, mode);
    assert.deepEqual(got.sections, want.sections, mode);
    assert.equal(got.topIsQuery, want.top_is_query, mode);
    assert.equal(got.topIsC, want.top_is_c, mode);
    assert.equal(got.topIsB, want.top_is_b, mode);
    assert.equal(got.onlyC, want.only_c, mode);
  }
});

test("the build-time figure shows what the model computes", () => {
  const nn = m.neighbours(e, m.lookupWord(e, initial.word), 10);
  initial.neighbours.forEach(([w, c], i) => {
    assert.equal(e.words[nn[i].idx], w);
    assert.ok(Math.abs(nn[i].cos - c) < 1e-6);
  });
  const [a, b, c] = initial.analogy.q.map((w) => m.lookupWord(e, w));
  for (const [mode, exclude] of [["excl", true], ["incl", false]]) {
    const res = m.analogy(e, a, b, c, 5, exclude);
    assert.deepEqual(res.top.map((s) => e.words[s.idx]), initial.analogy[mode].map(([w]) => w), mode);
    assert.deepEqual(res.queryRanks, initial.analogy.ranks);
  }
  const html = r.render({ src: "/x/vectors.bin" });
  assert.match(html, /data-src="\/x\/vectors.bin"/);
  for (const [w] of initial.neighbours) assert.ok(html.includes(`<span class="ee-word">${w}</span>`), w);
  assert.ok(html.includes(`${initial.accuracy.excl.correct.toLocaleString("en-US")} (`));
  for (const w of r.PRESET_WORDS) assert.notEqual(m.lookupWord(e, w), undefined, w);
  for (const q of r.PRESET_ANALOGIES) for (const w of q) assert.notEqual(m.lookupWord(e, w), undefined, w);
});

test("input is matched case-insensitively and unknown words are reported as missing", () => {
  assert.equal(m.lookupWord(e, "  The "), m.lookupWord(e, "the"));
  assert.equal(m.lookupWord(e, "qqqqzzzz"), undefined);
});
