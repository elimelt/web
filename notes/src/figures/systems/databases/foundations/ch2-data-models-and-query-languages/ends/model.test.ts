import assert from "node:assert/strict";
import { test } from "node:test";
import { reference, timedRows } from "../reference.ts";
import { CITIES, CROWDS, PLANS, crowd, walk, type Born } from "./model.ts";

const ref = reference();

test("rows and answers agree with SQLite's count for random crowds, from both birthplaces", () => {
  for (const e of ref.ends)
    for (const { id } of PLANS) {
      const w = walk(id, e.people, e.born);
      assert.equal(w.rows, e[id], `${e.people.length} people, ${id}, ${e.born}`);
      assert.equal(w.answer.length, e.answer);
    }
});

const best = (n: number, from: Born) => [...PLANS].sort((a, b) => walk(a.id, crowd(n), from).rows - walk(b.id, crowd(n), from).rows)[0].id;

test("the text: which way visits least", () => {
  assert.equal(CITIES, 1280);
  assert.deepEqual(CROWDS.map((n) => best(n, "us")), ["up", "up", "both", "both", "both", "both", "both", "both"]);
  assert.deepEqual([100, 300, 1000, 3000].map((n) => best(n, "na")), ["both", "both", "down", "down"]);
});

test("a climb is five places, and the person makes six", () => {
  const people = crowd(1000);
  const w = walk("both", people, "na");
  assert.equal(w.rows, 341 + 6 * w.born.size);
  assert.equal(walk("up", people, "na").rows, 11 * 1000);
});

test("a circle of places ends the printed query, and not one that counts its steps", () => {
  assert.ok(ref.circle.ends.length > 0);
  assert.equal(ref.circle.counting, 5000);
});

test("the timed queries are the ones printed, and visit the rows the page counts", () => {
  assert.equal(timedRows(), true);
});
