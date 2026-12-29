import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { alone } from "../Editors/model.ts";
import { BELOW, BLOCK, START, keys, run, whole, type State, type Way } from "./model.ts";

const file = new URL("../../../../../../../content/systems/distributed-systems/replication-and-consistency/crdts-experiments/lines-results.json", import.meta.url);
const real = JSON.parse(readFileSync(file, "utf8")).results;
const ways: Way[] = ["up", "down"];

test("either way of typing leaves the same copy", () => {
  for (const p of ["Ana", "Ben"] as const) for (const w of ways) assert.equal(alone(`${BELOW}\n`, keys(BLOCK[p], w)), [...BLOCK[p], BELOW, ""].join("\n"));
});
test("the left-neighbour rule gives Automerge's list, for all four ways of typing", () => {
  for (const Ana of ways) for (const Ben of ways) assert.deepEqual(run({ rule: "left", way: { Ana, Ben } }).map((r) => r.text), real[`automerge ${Ana} ${Ben}`]);
});
test("what the note says", () => {
  const upUp = run(START);
  assert.deepEqual(upUp.map((r) => r.text), ["Cook:", "Sleep:", "mugs", "mats", "stove", "tent", "water"]);
  assert.ok(upUp.every((r) => r.on === -1), "every line hangs on the start");
  assert.equal(whole(upUp), false);
  for (const Ana of ways) for (const Ben of ways) {
    assert.ok(whole(run({ rule: "either", way: { Ana, Ben } } as State)));
    assert.equal(whole(real[`yjs ${Ana} ${Ben}`].map((text: string) => ({ text, who: BLOCK.Ana.includes(text) ? "Ana" : BLOCK.Ben.includes(text) ? "Ben" : "0", on: -1 }))), true);
  }
  assert.ok(whole(run({ rule: "left", way: { Ana: "down", Ben: "down" } })));
});
