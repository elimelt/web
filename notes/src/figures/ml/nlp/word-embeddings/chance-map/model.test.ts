// The table's rows against NumPy's reading of the same corpus (export_rows.py).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { type By, decode, ratio, strongest } from "./model.ts";
import { MARKS, dots, labels, px, py } from "./render.ts";

const dir = new URL("../../../../../../content/ml/nlp/word-embeddings-experiments/rows/", import.meta.url);
const rows = decode(gunzipSync(readFileSync(new URL("rows.bin.gz", dir))));
const want = JSON.parse(readFileSync(new URL("rows-check.json", dir), "utf8"));

test("every row, ranked both ways, matches NumPy", () => {
  assert.equal(rows.length, want.rows.length);
  want.rows.forEach((w: any, i: number) => {
    assert.equal(rows[i].word, w.word);
    assert.equal(rows[i].entries.length, w.neighbours);
    assert.equal(rows[i].entries.filter((e) => ratio(e) < 1).length, w.below);
    for (const [key, top] of Object.entries<[string, number, number][]>(w.tops)) {
      const [by, least] = key.split(" ");
      const got = strongest(rows[i].entries, by as By, Number(least));
      assert.deepEqual(got.map((e) => [e.word, e.met]), top.map((t) => [t[0], t[1]]), `${w.word} ${key}`);
      got.forEach((e, j) => assert.ok(Math.abs(e.chance - top[j][2]) < 1e-4));
    }
  });
});

test("a pair counts the same from both sides", () => {
  const met = (a: string, b: string) => rows.find((r) => r.word === a)!.entries.find((e) => e.word === b)?.met;
  for (const a of rows) for (const b of rows) assert.equal(met(a.word, b.word), met(b.word, a.word));
});

test("every pair is on the map, and labels never overlap", () => {
  for (const r of rows) {
    for (const e of r.entries) {
      assert.ok(px(e.chance) >= 0 && px(e.chance) <= 100, `${r.word} ${e.word}`);
      assert.ok(py(e.met) >= 0 && py(e.met) <= 100, `${r.word} ${e.word}`);
    }
    for (const by of ["count", "pmi"] as By[])
      for (const least of MARKS) {
        const boxes = labels(strongest(r.entries, by, least)).map((l) => l.box);
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])));
        assert.ok(boxes.length >= Math.min(1, strongest(r.entries, by, least).length));
      }
  }
  assert.ok(dots(rows[0].entries, 1).length < 60_000);
});
