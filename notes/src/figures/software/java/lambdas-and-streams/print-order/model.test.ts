import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BATCHED, PRINTED, marks } from "./model.ts";

test("the right column is what Laziness.java printed", () => {
  const out = readFileSync("content/software/java/lambdas-and-streams-experiments/laziness.txt", "utf8");
  assert.deepEqual(out.trim().split("\n"), PRINTED);
});

test("the left column runs filter on all four names, then map on the two that pass", () => {
  const names = ["dee", "bo", "amy", "cy"];
  const kept = names.filter((n) => n.length === 2);
  assert.deepEqual(BATCHED, ["built", ...names.map((n) => `filter ${n}`), ...kept.map((n) => `map ${n}`), kept[0].toUpperCase()]);
});

test("three of its lines are never printed", () => {
  assert.deepEqual(BATCHED.filter((_, i) => marks(BATCHED)[i] === "never"), ["filter amy", "filter cy", "map cy"]);
});
