import assert from "node:assert/strict";
import { test } from "node:test";
import { reference } from "../reference.ts";
import { CITIES, CROWDS, PLANS, crowd, walk } from "./model.ts";

test("rows and answers agree with SQLite's count for seven random crowds", () => {
  for (const e of reference().ends)
    for (const { id } of PLANS) {
      const w = walk(id, e.people);
      assert.equal(w.rows, e[id], `${e.people.length} people, ${id}`);
      assert.equal(w.answer.length, e.answer);
    }
});

test("each plan reads least for some crowd on the slider, as the text says", () => {
  const best = CROWDS.map((n) => [...PLANS].sort((a, b) => walk(a.id, crowd(n)).rows - walk(b.id, crowd(n)).rows)[0].id);
  assert.deepEqual(new Set(best), new Set(["up", "both", "down"]));
  assert.equal(CITIES, 405);
});

test("the text: 213 of 3,000 people are born in the United States", () => {
  assert.equal(walk("both", crowd(3000)).born.size, 213);
  const best = (n: number) => [...PLANS].sort((a, b) => walk(a.id, crowd(n)).rows - walk(b.id, crowd(n)).rows)[0].id;
  assert.deepEqual([3, 100, 3000].map(best), ["up", "both", "down"]);
});
