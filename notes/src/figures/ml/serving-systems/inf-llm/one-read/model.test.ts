import assert from "node:assert/strict";
import { test } from "node:test";
import { BLOCK, BLOCKS, kinds, LOADED } from "./model.ts";
import { render } from "./render.ts";

const count = (kind: string): number => kinds().filter((k) => k === kind).length;

test("a step reads what the paper's settings say", () => {
  assert.equal(BLOCKS * BLOCK, 128_000);
  assert.equal(count("looked"), LOADED);
  assert.equal(count("always") * BLOCK, 128 + 4096);
  assert.equal((count("always") + count("looked")) * BLOCK, 16_512);
  assert.equal(count("stored"), 871);
});

test("the first and the latest blocks are never the looked-up ones", () => {
  const all = kinds();
  assert.equal(all[0], "always");
  assert.ok(all.slice(-32).every((k) => k === "always"));
  assert.ok(all.slice(1, -32).every((k) => k !== "always"));
});

test("every block is drawn once", () => {
  assert.equal(render().match(/M\d+ \d+h8/g)?.length, BLOCKS);
});
