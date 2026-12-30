import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { column, inNumbers, render } from "./render.ts";
import { MESSAGE, SHARES } from "./shares.ts";

const root = new URL("../../../../../../", import.meta.url);
const stored = JSON.parse(readFileSync(new URL("content/math/probability/markov-chain-monte-carlo-experiments/shares.json", root), "utf8"));

test("the drawn shares are the recorded ones", () => {
  assert.equal(MESSAGE, stored.message);
  assert.deepEqual(SHARES, stored.shares);
});

test("every letter has a column, and none is taller than the whole", () => {
  for (const c of new Set(MESSAGE.replaceAll(" ", ""))) {
    assert.ok(Object.values(SHARES[c]).reduce((a, b) => a + b, 0) <= 1.005);
    assert.match(column(c, 0), /<text/);
  }
  assert.equal((render().match(/<svg/g) ?? []).length, MESSAGE.split(" ").length);
  assert.doesNotMatch(render(), /NaN|undefined/);
});

test("a column is filled to the top, and the list marks the right reading", () => {
  assert.match(column("m", 0), /<rect/);
  assert.equal(inNumbers("k"), "y 83%, <b>k 16%</b>");
  assert.equal((render().match(/<li>/g) ?? []).length, Object.keys(SHARES).length);
});
