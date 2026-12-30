import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CHECKS, PLACES, STORY, notices } from "./model.ts";
import { render, rows } from "./render.ts";

const recorded = JSON.parse(readFileSync(new URL("../../../../../../../content/systems/security/red-and-blue/supply-chain-experiments/custody.json", import.meta.url), "utf8"));

test("the bars agree with the toy distribution path in custody.py", () => {
  assert.deepEqual(Object.keys(recorded), [...PLACES]);
  for (const p of PLACES)
    assert.deepEqual(Object.fromEntries(CHECKS.map((c) => [c.id, notices(c, p)])), recorded[p]);
});

test("a change in the source is detected by review alone", () => {
  assert.deepEqual(CHECKS.filter((c) => notices(c, "source")).map((c) => c.id), ["reading"]);
});

test("every state draws five rows, a band in each, and has a description", () => {
  for (const p of PLACES) {
    const html = rows(p);
    assert.equal(html.match(/class="band"/g)?.length, 5);
    assert.equal(html.match(/class="mark"/g)?.length, CHECKS.filter((c) => notices(c, p)).length);
    assert.ok(STORY[p].length > 40);
  }
  assert.equal(render("x").match(/type="radio"/g)?.length, 5);
});
