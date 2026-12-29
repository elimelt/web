import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { alone } from "../Editors/model.ts";
import { BELOW, BLOCK, START, keys, run, whole, type State, type Way } from "./model.ts";

const file = new URL("../../../../../../../content/systems/distributed-systems/replication-and-consistency/crdts-experiments/lines-results.json", import.meta.url);
const real = JSON.parse(readFileSync(file, "utf8")).results;
const ways: Way[] = ["up", "down"];

test("either way of typing leaves the same copy", () => {
  for (const p of ["Iris", "Omar"] as const) for (const w of ways) assert.equal(alone(`${BELOW}\n`, keys(BLOCK[p], w)), [...BLOCK[p], BELOW, ""].join("\n"));
});
test("the left-neighbour rule gives Automerge's list, for all four ways of typing", () => {
  for (const Iris of ways) for (const Omar of ways) assert.deepEqual(run({ rule: "left", way: { Iris, Omar } }).map((r) => r.text), real[`automerge ${Iris} ${Omar}`]);
});
test("what the note says", () => {
  const upUp = run(START);
  assert.deepEqual(upUp.map((r) => r.text), ["Cook:", "Sleep:", "mugs", "mats", "stove", "tent", "water"]);
  assert.ok(upUp.every((r) => r.on === -1), "every line hangs on the start");
  assert.equal(whole(upUp), false);
  for (const Iris of ways) for (const Omar of ways) {
    assert.ok(whole(run({ rule: "either", way: { Iris, Omar } } as State)));
    assert.equal(whole(real[`yjs ${Iris} ${Omar}`].map((text: string) => ({ text, who: BLOCK.Iris.includes(text) ? "Iris" : BLOCK.Omar.includes(text) ? "Omar" : "0", on: -1 }))), true);
  }
  assert.ok(whole(run({ rule: "left", way: { Iris: "down", Omar: "down" } })));
});
