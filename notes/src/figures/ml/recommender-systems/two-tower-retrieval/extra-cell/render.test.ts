import assert from "node:assert/strict";
import { test } from "node:test";
import data from "./data.json" with { type: "json" };
import { dot } from "./render.ts";

test("the printed products are those of the printed vectors", () => {
  for (const b of data.books) assert.ok(Math.abs(dot(data.user, b.vector) - b.score) < 0.03);
});

test("the last cell turns the order round", () => {
  const [a, b] = data.books;
  assert.ok(a.score > b.score && a.score + a.logP < b.score + b.logP);
});
