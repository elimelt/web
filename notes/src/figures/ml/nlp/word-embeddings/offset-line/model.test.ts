// Neighbours, analogies and accuracies against a NumPy computation in float64
// on the same quantized vectors (export_figure.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { type Scored, accuracy, analogy, decode, lookupWord, neighbours } from "./model.ts";
import { solve, status } from "./render.ts";

const dir = new URL("../../../../../../content/ml/nlp/word-embeddings-experiments/figure/", import.meta.url);
const ref = JSON.parse(readFileSync(new URL("figure-check.json", dir), "utf8"));
const e = decode(gunzipSync(readFileSync(new URL("vectors.bin.gz", dir))));

function same(got: Scored[], want: { idx: number[]; cos: number[] }, what: string) {
  assert.equal(got.length, want.idx.length, what);
  got.forEach((s, i) => {
    assert.ok(Math.abs(s.cos - want.cos[i]) < 1e-9, `${what}: score ${i}`);
    // The same word, or one tied with it.
    const j = want.idx.indexOf(s.idx);
    assert.ok(j >= 0 && Math.abs(want.cos[j] - s.cos) < 1e-9, `${what}: word ${i}`);
  });
}

test("neighbours and analogies match NumPy", () => {
  assert.equal(e.n, ref.n);
  for (const c of ref.neighbours) same(neighbours(e, lookupWord(e, c.word)!, 10), c, c.word);
  for (const c of ref.analogies) {
    const [a, b, d] = c.q.map((w: string) => lookupWord(e, w));
    same(analogy(e, a, b, d, 5, true).top, c.excl, `${c.q} barred`);
    same(analogy(e, a, b, d, 5, false).top, c.incl, `${c.q} free`);
  }
});

test("scores over all questions match NumPy", () => {
  for (const [key, exclude] of [["excl", true], ["incl", false]] as const) {
    const [got, want] = [accuracy(e, exclude), ref.accuracy[key]];
    assert.deepEqual([got.correct, got.total, got.topIsQuery, got.onlyC, got.onlyCFree], [want.correct, want.total, want.top_is_query, want.only_c, want.only_c_free]);
  }
});

test("the reader's words: barred, allowed, unknown, empty", () => {
  const l = solve(e, ["man", " King ", "woman"]);
  assert.ok(!("missing" in l));
  const own = ["man", "king", "woman"].map((w) => e.index.get(w));
  assert.ok(l.barred.every((s) => !own.includes(s.idx)) && l.alone.every((s) => !own.includes(s.idx)));
  assert.equal(e.words[l.free[0].idx], "king");
  assert.match(status(solve(e, ["man", "zyzzyva<", "woman"]), e.n), /zyzzyva&lt;/);
  assert.match(status(solve(e, ["man", "", "woman"]), e.n), /Three words/);
  assert.ok(!("missing" in solve(e, ["man", "man", "man"])));
});
