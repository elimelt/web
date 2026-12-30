// Every ranking is compared with ir_bench.BM25, which scored the whole collection (expected.json).
import assert from "node:assert/strict";
import test from "node:test";
import expected from "./expected.json" with { type: "json" };
import { MEAN, N, RIGHT, parse, parts, rankOf, scores, title, top } from "./model.ts";

test("the collection's size and mean length", () => {
  assert.equal(N, expected.N);
  assert.ok(Math.abs(MEAN - expected.mean) < 1e-9);
});

test("ranks and scores agree with the Python index", () => {
  for (const c of expected.cases) {
    const q = parse(c.q);
    assert.deepEqual(q.unknown, [], c.q);
    const s = scores(q, c.k1, c.b);
    const want = c.top.filter(([, x]) => x > 0);
    const got = top(s, 8);
    assert.equal(got.length, want.length, c.q);
    got.forEach((h, i) => assert.ok(Math.abs(h.score - want[i][1]) < 1e-9, c.q));
    for (const h of got) {
      const sum = parts(q, h.doc, c.k1, c.b).reduce((a, p) => a + p.value, 0);
      assert.ok(Math.abs(sum - h.score) < 1e-9);
    }
    // sums in another order can split a tie, so ranks are compared only where the score is clear
    for (const id of ["1088", "1100"] as const) {
      const near = s.filter((x) => x > 0 && Math.abs(x - s[RIGHT[id]]) < 1e-9).length;
      if (near <= 1) assert.equal(rankOf(s, RIGHT[id]), c.ranks[id], c.q);
    }
  }
});

test("the ranks the note states", () => {
  const rank = (q: string) => rankOf(scores(parse(q)), RIGHT["1088"]);
  const claim = "Silencing of Bcl2 is important for the maintenance and progression of tumors.";
  assert.equal(rank(claim), 74);
  assert.equal(rank(claim.replace("Bcl2", "BCL-2")), 2);
  assert.equal(rank(claim.replace("tumors", "leukemia")), 9);
  assert.equal(rank(claim.replace("Bcl2", "BCL-2").replace("tumors", "leukemia")), 1);
  assert.match(title(RIGHT["1088"])!, /^Antiapoptotic BCL-2/);
});

test("empty, unknown and repeated words", () => {
  assert.deepEqual(parse("of the , ."), { words: [], unknown: [] });
  assert.deepEqual(parse("zebra Zebra zebra").unknown, ["zebra", "Zebra"]);
  assert.equal(top(scores(parse("")), 3).length, 0);
  assert.equal(parts(parse("tumor tumors"), RIGHT["1088"]).length, 1);
});
