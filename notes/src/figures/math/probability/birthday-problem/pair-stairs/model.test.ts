import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LINES } from "./data.ts";
import { BATCHES, DIGITS, SIZE, chance, firsts, matches, pairs } from "./model.ts";
import { START, stairs, view } from "./render.ts";

const folder = new URL("../../../../../../content/math/probability/birthday-problem-experiments/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, folder), "utf8");
const reference = JSON.parse(read("figure.json"));

test("the names are the ones the script took from Git's history", () => {
  assert.deepEqual(LINES, read("first-commits.txt").trim().split("\n"));
  assert.ok(BATCHES.every((b) => b.length === SIZE));
  assert.equal(BATCHES[0][0], "e83", "Git's first commit is e83c5163");
});

test("matches, first matches and chances agree with the Python script", () => {
  for (const digits of DIGITS) {
    const r = reference[digits];
    BATCHES.forEach((_, batch) => {
      const all = matches({ n: SIZE, digits, batch });
      assert.equal(all.length, r.matches[batch]);
      assert.deepEqual(all[0] ?? null, r.first[batch]);
    });
    assert.deepEqual(firsts(digits).map((j) => j ?? null), r.first.map((f: number[] | null) => f && f[1]));
    r.chance.forEach((p: number, k: number) => assert.ok(Math.abs(chance(k + 1, digits) - p) < 1e-12));
  }
});

test("the stairs hold one cell for each pair", () => {
  for (const n of [1, 2, 20, SIZE]) {
    let area = 0;
    for (const [, h] of stairs(n).matchAll(/V(\d+)H/g)) area += Number(h);
    assert.equal(area, pairs(n));
  }
});

test("every state draws", () => {
  for (const digits of DIGITS)
    for (let batch = 0; batch < BATCHES.length; batch++)
      for (const n of [1, 2, 20, SIZE]) {
        const v = view({ n, digits, batch });
        assert.doesNotMatch(JSON.stringify(v), /NaN|undefined|Infinity/);
        assert.equal((v.here.match(/M/g) ?? []).length, Number(v.found));
      }
  const v = view(START);
  assert.deepEqual([v.commits, v.pairs, v.average, v.found, v.chance], ["20 commits", "190 pairs", "0.74", "1", "53%"]);
  assert.deepEqual([view({ n: 16, digits: 1, batch: 0 }).chance, view({ n: 17, digits: 1, batch: 0 }).chance], ["over 99.9%", "100%"]);
  assert.match(v.first, /commits 5 and 18, .*19/);
  assert.deepEqual([view({ ...START, n: 1 }).pairs, view({ ...START, n: 2 }).pairs], ["0 pairs", "1 pair"]);
});
