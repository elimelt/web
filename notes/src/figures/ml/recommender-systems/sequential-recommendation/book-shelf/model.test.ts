import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { READERS, build } from "./build-opening.ts";
import { all, fade, last, open, view, type ShelfFile } from "./model.ts";
import opening from "./opening.json" with { type: "json" };

const folder = new URL("../../../../../../content/ml/recommender-systems/sequential-recommendation-experiments/", import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, folder), "utf8"));
const shelf = (r: number) => open(read(`shelf-${r}.json`) as ShelfFile);
const check = read("shelf-check.json") as Record<string, { open: string; half: number | null; rank: number; score: number }[]>;

test("the opening state is what the model computes", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(build())), opening);
});

test("ranks and scores match NumPy over all 10,000 books", () => {
  for (const r of READERS) {
    const s = shelf(r);
    for (const c of check[r]) {
      const w = [...c.open].map(Number).map((o, i) => (c.half ? o * fade(s, c.half)[i] : o));
      const v = view(s, w);
      const mine = v.rows.find((x) => x.next)!.score;
      assert.ok(Math.abs(mine - c.score) < 5e-4, `${r} score ${mine} ${c.score}`);
      if (c.score === 0 && !c.half) assert.equal(v.rank, null);
      // Votes are rounded to 1/60,000, so books that all but tie can swap.
      else assert.ok(Math.abs(v.rank! - c.rank) <= Math.max(1, 0.01 * c.rank), `${r} rank ${v.rank} ${c.rank}`);
    }
  }
});

test("nothing open, and one book open", () => {
  const s = shelf(READERS[0]);
  assert.equal(view(s, s.books.map(() => 0)).rank, null);
  assert.ok(view(s, last(s, 1)).rows.length >= 1);
  assert.deepEqual(last(s, s.books.length), all(s));
});
