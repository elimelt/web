import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LINES, PRINTED, marks, toggle, verdict } from "./model.ts";

test("the answer is what Laziness.java printed", () => {
  const out = readFileSync("content/software/java/lambdas-and-streams-experiments/laziness.txt", "utf8");
  assert.deepEqual(out.trim().split("\n"), PRINTED);
  assert.ok(PRINTED.every((l) => LINES.includes(l)));
  assert.notDeepEqual(LINES.filter((l) => PRINTED.includes(l)), PRINTED);
});

test("a line is added at the end and taken out where it stands", () => {
  assert.deepEqual(toggle(toggle(toggle([], "a"), "b"), "a"), ["b"]);
});

test("each way of being wrong gets its own answer", () => {
  assert.match(verdict(PRINTED), /Line for line/);
  assert.match(verdict([]), /whole printout/);
  const two = ["filter dee", "filter bo", "filter amy", "filter cy", "map bo", "map cy", "BO"];
  assert.match(verdict(two), /two loops/);
  assert.match(verdict(["built", ...two]), /two loops/);
  assert.match(verdict(["built", "filter dee", "filter bo", "map bo", "filter amy", "filter cy", "map cy", "BO"]), /stops reading/);
  assert.match(verdict(["filter dee", "filter bo", "map bo", "built", "BO"]), /first line/);
  assert.match(verdict(["built", "filter bo", "map bo", "BO"]), /dee fails/);
  assert.match(verdict(["built", "filter dee", "map bo", "filter bo", "BO"]), /another order/);
  assert.match(verdict(["filter dee", "filter bo", "map bo", "BO"]), /some others/);
});

test("marks", () => {
  assert.deepEqual(marks(PRINTED), PRINTED.map(() => "right"));
  assert.deepEqual(marks(["filter dee", "filter bo", "filter amy", "map bo", "BO"]), ["right", "right", "never", "right", "right"]);
  assert.deepEqual(marks(["filter dee", "filter bo", "map bo", "built"]), ["right", "right", "right", "moved"]);
  assert.deepEqual(marks([]), []);
});
